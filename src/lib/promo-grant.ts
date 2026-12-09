import { checkPromo, type PromoCode } from "./promo-codes.ts";

type PromoSql = {
  <T = Record<string, unknown>>(strings: TemplateStringsArray, ...values: unknown[]): Promise<T[]>;
};

/** Typed code did not match an open promo, or this number cannot take it. */
export class PromoRefuse extends Error {
  readonly code = "promo";
  readonly reason?: "full";
  constructor(reason?: "full") {
    super("promo");
    this.name = "PromoRefuse";
    this.reason = reason;
  }
}

/** Official list entry for what was typed, ignoring how many times it was used. */
export function officialPromo(typed: string, now = Date.now(), list?: PromoCode[]) {
  const result = list ? checkPromo(typed, [], now, list) : checkPromo(typed, [], now);
  if (!result.ok) return null;
  return result.promo;
}

/**
 * Count and store one use of the official code. Call this inside the sign-up
 * transaction: the lock, the count, and the insert share that transaction.
 * A full code or a number that already used it throws and must roll the sign-up back.
 */
export async function claimPromoUse(
  sql: PromoSql,
  phone: string,
  typed: string,
  now = Date.now(),
  list?: PromoCode[],
) {
  const promo = officialPromo(typed, now, list);
  if (!promo) throw new PromoRefuse();
  await sql`select pg_advisory_xact_lock(hashtext(${`souq-promo:${promo.code}`}))`;
  const used = await sql<{ n: number }>`
    select count(*)::int as n from souq_promo_uses
    where lower(code) = lower(${promo.code})
  `;
  if (Number(used[0]?.n ?? 0) >= promo.maxUses) throw new PromoRefuse("full");
  const mine = await sql<{ phone: string }>`
    select phone from souq_promo_uses
    where lower(code) = lower(${promo.code}) and phone = ${phone}
    limit 1
  `;
  if (mine[0]) throw new PromoRefuse();
  try {
    await sql`
      insert into souq_promo_uses (code, phone, plan, months)
      values (${promo.code}, ${phone}, ${promo.plan}, ${promo.months})
    `;
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String((error as { code?: string }).code) : "";
    if (code === "23505") throw new PromoRefuse();
    throw error;
  }
  return promo;
}
