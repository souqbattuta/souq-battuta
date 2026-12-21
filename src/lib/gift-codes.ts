import { createHash } from "node:crypto";
import { claimPromoUse, officialPromo, PromoRefuse } from "./promo-grant.ts";

type Sql = {
  <T = Record<string, unknown>>(strings: TemplateStringsArray, ...values: unknown[]): Promise<T[]>;
};

export type GiftError = "invalid" | "used" | "expired" | "higher" | "full";

const RANK: Record<string, number> = { free: 0, basic: 1, pro: 2, grow: 2, premium: 3 };

export function normalizePlanCode(code: string) {
  return String(code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** SHA-256 of the normalised code. The plain code is not stored. */
export function planCodeHash(code: string) {
  return createHash("sha256").update(normalizePlanCode(code)).digest("hex");
}

export function planRank(plan: string | null | undefined) {
  return RANK[String(plan ?? "free")] ?? 0;
}

/** A paid plan that has not ended outranks a code. No end date still counts as current. */
export function codeIsLower(codePlan: string, currentPlan: string | null | undefined, currentEnds: number, now: number) {
  const active = !currentEnds || currentEnds >= now;
  if (!active) return false;
  return planRank(codePlan) < planRank(currentPlan);
}

export function extendPlan(currentEnds: number, months: number, now: number) {
  return Math.max(currentEnds || 0, now) + months * 30 * 86400000;
}

type GiftRow = {
  plan: string;
  months: number;
  max_uses: number;
  expires_at: string | Date | null;
  closed: boolean;
  batch: string;
};

function asGift(row: GiftRow | undefined, now: number): { ok: true; row: GiftRow } | { ok: false; error: GiftError } {
  if (!row || row.closed) return { ok: false, error: "invalid" };
  if (row.expires_at && new Date(row.expires_at).getTime() <= now) return { ok: false, error: "expired" };
  return { ok: true, row };
}

async function readGift(sql: Sql, hash: string) {
  const rows = await sql<GiftRow>`
    select plan, months, max_uses, expires_at, closed, batch
    from souq_gift_codes where code_hash = ${hash}
  `;
  return rows[0];
}

async function useCount(sql: Sql, hash: string) {
  const rows = await sql<{ n: number }>`select count(*)::int as n from souq_gift_code_uses where code_hash = ${hash}`;
  return Number(rows[0]?.n ?? 0);
}

/** Look up a code without spending it. Official list first, then the gift hash. */
export async function previewPlanCode(sql: Sql, typed: string, now = Date.now()) {
  const official = officialPromo(typed, now);
  if (official) return { ok: true as const, kind: "official" as const, plan: official.plan, months: official.months };
  const hash = planCodeHash(typed);
  const found = asGift(await readGift(sql, hash), now);
  if (!found.ok) return found;
  if ((await useCount(sql, hash)) >= Number(found.row.max_uses)) return { ok: false as const, error: "used" as const };
  return { ok: true as const, kind: "gift" as const, plan: found.row.plan, months: Number(found.row.months) };
}

async function writePlan(sql: Sql, phone: string, data: Record<string, unknown>, plan: string, planEnds: number) {
  const next = { ...data, planEnds, paymentStatus: "active" };
  delete next.pendingPlan;
  await sql`update souq_accounts set plan = ${plan}, data = ${JSON.stringify(next)}::jsonb, updated_at = now() where phone = ${phone}`;
  await sql`update souq_shops set plan = ${plan}, updated_at = now() where owner_phone = ${phone}`;
}

/**
 * Spend a gift code inside the caller's transaction.
 * The lock, the count, and the use row share that transaction.
 */
export async function redeemGiftCode(
  sql: Sql,
  phone: string,
  typed: string,
  current: { plan: string | null; ends: number; data: Record<string, unknown> } | null,
  now = Date.now(),
) {
  const hash = planCodeHash(typed);
  await sql`select pg_advisory_xact_lock(hashtext(${`souq-gift:${hash}`}))`;
  const found = asGift(await readGift(sql, hash), now);
  if (!found.ok) {
    const error = new Error("gift") as Error & { reason: GiftError };
    error.name = "GiftRefuse";
    error.reason = found.error;
    throw error;
  }
  const row = found.row;
  if (current && codeIsLower(row.plan, current.plan, current.ends, now)) {
    const error = new Error("gift") as Error & { reason: GiftError };
    error.name = "GiftRefuse";
    error.reason = "higher";
    throw error;
  }
  const used = await useCount(sql, hash);
  if (used >= Number(row.max_uses)) {
    const error = new Error("gift") as Error & { reason: GiftError };
    error.name = "GiftRefuse";
    error.reason = "used";
    throw error;
  }
  const mine = await sql<{ phone: string }>`select phone from souq_gift_code_uses where code_hash = ${hash} and phone = ${phone} limit 1`;
  if (mine[0]) {
    const error = new Error("gift") as Error & { reason: GiftError };
    error.name = "GiftRefuse";
    error.reason = "used";
    throw error;
  }
  try {
    await sql`insert into souq_gift_code_uses (code_hash, phone) values (${hash}, ${phone})`;
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String((error as { code?: string }).code) : "";
    if (code === "23505") {
      const refused = new Error("gift") as Error & { reason: GiftError };
      refused.name = "GiftRefuse";
      refused.reason = "used";
      throw refused;
    }
    throw error;
  }
  const planEnds = extendPlan(current?.ends ?? 0, Number(row.months), now);
  if (current) await writePlan(sql, phone, current.data, row.plan, planEnds);
  if (row.batch === "gift-2026-11") console.info("gift code redeemed, batch gift-2026-11");
  return { plan: row.plan, planEnds, months: Number(row.months) };
}

/** Signed-in seller. Official codes keep their rules; anything else is a gift hash. */
export async function redeemForSeller(sql: Sql, phone: string, typed: string, now = Date.now()) {
  const rows = await sql<{ plan: string | null; role: string; data: Record<string, unknown> | string | null }>`
    select plan, role, data from souq_accounts where phone = ${phone}
  `;
  const account = rows[0];
  if (!account || account.role !== "seller") return { ok: false as const, error: "auth" as const };
  const data = account.data && typeof account.data === "object" ? account.data : {};
  const ends = typeof data.planEnds === "number" ? data.planEnds : 0;
  const current = { plan: account.plan, ends, data };
  const official = officialPromo(typed, now);
  if (official) {
    if (codeIsLower(official.plan, current.plan, current.ends, now)) return { ok: false as const, error: "higher" as const };
    try {
      const promo = await claimPromoUse(sql, phone, typed, now);
      const planEnds = extendPlan(current.ends, promo.months, now);
      await writePlan(sql, phone, current.data, promo.plan, planEnds);
      return { ok: true as const, kind: "official" as const, plan: promo.plan, planEnds };
    } catch (error) {
      if (error instanceof PromoRefuse) return { ok: false as const, error: error.reason === "full" ? "full" as const : "used" as const };
      throw error;
    }
  }
  try {
    const granted = await redeemGiftCode(sql, phone, typed, current, now);
    return { ok: true as const, kind: "gift" as const, plan: granted.plan, planEnds: granted.planEnds };
  } catch (error) {
    const reason = error && typeof error === "object" && (error as { name?: string }).name === "GiftRefuse" ? (error as { reason?: GiftError }).reason : undefined;
    if (reason) return { ok: false as const, error: reason };
    throw error;
  }
}

/** Every try counts, including a wrong, used, or expired code. */
export async function noteGiftHit(sql: Sql, bucket: string, limit: number, windowSeconds: number) {
  const rows = await sql<{ hits: number }>`
    insert into souq_rate (bucket, hits, window_start)
    values (${bucket}, 1, now())
    on conflict (bucket) do update set
      hits = case
        when souq_rate.window_start < now() - (${windowSeconds} * interval '1 second') then 1
        else souq_rate.hits + 1
      end,
      window_start = case
        when souq_rate.window_start < now() - (${windowSeconds} * interval '1 second') then now()
        else souq_rate.window_start
      end
    returning hits
  `;
  return Number(rows[0]?.hits ?? 1) <= limit;
}

export async function giftBatchCounts(sql: Sql, batch = "gift-2026-11") {
  const rows = await sql<{ total: number; used: number; unused: number; expired: number }>`
    select
      count(*)::int as total,
      count(*) filter (where uses > 0)::int as used,
      count(*) filter (where uses = 0 and expired = false and closed = false)::int as unused,
      count(*) filter (where expired)::int as expired
    from (
      select
        c.closed,
        (c.expires_at is not null and c.expires_at <= now()) as expired,
        (select count(*)::int from souq_gift_code_uses u where u.code_hash = c.code_hash) as uses
      from souq_gift_codes c
      where c.batch = ${batch}
    ) gifts
  `;
  const row = rows[0];
  return {
    total: Number(row?.total ?? 0),
    used: Number(row?.used ?? 0),
    unused: Number(row?.unused ?? 0),
    expired: Number(row?.expired ?? 0),
  };
}
