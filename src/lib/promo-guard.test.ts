import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { eraseAccountData } from "./account-delete.ts";
import { PROMO_CODES, type PromoCode } from "./promo-codes.ts";
import { claimPromoUse, PromoRefuse } from "./promo-grant.ts";
import { duplicateUsernameCount, logDuplicateUsernames } from "./reserved-brand.ts";
import { countPublicView } from "./shop-views.ts";
import { pendingDigest, readGuardedPending, savePendingProfile } from "./signup-pending.ts";

const KNOWN = [
  ["HALA-FREE6", "free", 6, 200],
  ["HALA-BASIC3", "basic", 3, 100],
  ["HALA-GROW2", "premium", 2, 50],
  ["HALA-PRO1", "premium", 1, 20],
  ["TEST-BASIC", "basic", 1, 80],
  ["TEST-GROW", "premium", 1, 80],
  ["TEST-PRO", "premium", 1, 80],
  ["TEST-PREMIUM", "premium", 1, 80],
] as const;

type Queryable = {
  query: (text: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
};

function asSql(queryable: Queryable) {
  const run = async (text: string, params: unknown[] = []) => (await queryable.query(text, params)).rows;
  const sql = (async (strings: TemplateStringsArray, ...values: unknown[]) => {
    let text = strings[0] ?? "";
    for (let i = 0; i < values.length; i += 1) text += `$${i + 1}${strings[i + 1] ?? ""}`;
    return run(text, values);
  }) as ((strings: TemplateStringsArray, ...values: unknown[]) => Promise<Record<string, unknown>[]>) & {
    query: <T>(text: string, params?: unknown[]) => Promise<T[]>;
  };
  sql.query = <T>(text: string, params: unknown[] = []) => run(text, params) as Promise<T[]>;
  return sql;
}

function migrationNames() {
  return readdirSync(join(process.cwd(), "migrations")).filter((name) => name.endsWith(".sql")).sort();
}

async function openPg(names = migrationNames()) {
  const { PGlite } = await import("@electric-sql/pglite");
  const pg = new PGlite();
  await pg.waitReady;
  const dir = join(process.cwd(), "migrations");
  for (const name of names) await pg.exec(readFileSync(join(dir, name), "utf8"));
  return { pg, sql: asSql(pg) };
}

async function claim(
  pg: { transaction: <T>(fn: (tx: Queryable) => Promise<T>) => Promise<T> },
  phone: string,
  typed: string,
  list?: PromoCode[],
) {
  try {
    const promo = await pg.transaction(async (tx) => claimPromoUse(asSql(tx), phone, typed, Date.now(), list));
    return { ok: true as const, promo };
  } catch (error) {
    if (error instanceof PromoRefuse) return { ok: false as const, error: "promo" as const, reason: error.reason };
    throw error;
  }
}

function shopName(profile: unknown) {
  if (profile && typeof profile === "object" && "shopName" in profile) return String((profile as { shopName?: string }).shopName ?? "");
  if (typeof profile === "string") {
    try {
      return String((JSON.parse(profile) as { shopName?: string }).shopName ?? "");
    } catch {
      return "";
    }
  }
  return "";
}

test("the promo list is unchanged", () => {
  assert.deepEqual(
    PROMO_CODES.map((item) => [item.code, item.plan, item.months, item.maxUses]),
    KNOWN.map((item) => [...item]),
  );
});

test("a lower-case promo uses the official code, and a full code refuses the next sign-up", async () => {
  const { pg, sql } = await openPg();
  const upper = await claim(pg, "+962791000001", "HALA-FREE6");
  const lower = await claim(pg, "+962791000002", "hala-free6");
  assert.equal(upper.ok, true);
  assert.equal(lower.ok, true);
  if (upper.ok) assert.equal(upper.promo.code, "HALA-FREE6");
  if (lower.ok) assert.equal(lower.promo.code, "HALA-FREE6");
  const stored = await sql.query<{ code: string }>(`select code from souq_promo_uses where lower(code) = 'hala-free6' order by phone`);
  assert.equal(stored.length, 2);
  assert.ok(stored.every((row) => row.code === "HALA-FREE6"));

  for (let i = 0; i < 198; i += 1) {
    await sql.query(
      `insert into souq_promo_uses (code, phone, plan, months) values ('HALA-FREE6', $1, 'free', 6)`,
      [`+962792${String(i).padStart(6, "0")}`],
    );
  }
  const full = await claim(pg, "+962791000099", "hala-free6");
  assert.equal(full.ok, false);
  if (!full.ok) assert.equal(full.reason, "full");
  const count = await sql.query<{ n: number }>(`select count(*)::int as n from souq_promo_uses where code = 'HALA-FREE6'`);
  assert.equal(Number(count[0]?.n), 200);
  const accounts = await sql.query(`select phone from souq_accounts where phone = '+962791000099'`);
  assert.equal(accounts.length, 0);
});

test("two sign-ups at once can take only the last free promo use", async () => {
  const { pg, sql } = await openPg();
  const once: PromoCode = { code: "ONCE-LAST", plan: "basic", months: 1, maxUses: 1, note: "", noteAr: "" };
  const [first, second] = await Promise.all([
    claim(pg, "+962793000001", "once-last", [once]),
    claim(pg, "+962793000002", "ONCE-LAST", [once]),
  ]);
  assert.equal([first, second].filter((item) => item.ok).length, 1);
  assert.equal([first, second].filter((item) => !item.ok).length, 1);
  const refused = [first, second].find((item) => !item.ok);
  if (refused && !refused.ok) assert.equal(refused.reason, "full");
  const rows = await sql.query<{ code: string }>(`select code from souq_promo_uses where lower(code) = 'once-last'`);
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.code, "ONCE-LAST");
});

test("the same number cannot use a promo twice, even after the account is deleted", async () => {
  const { pg, sql } = await openPg();
  const phone = "+962794000010";
  const first = await claim(pg, phone, "hala-basic3");
  assert.equal(first.ok, true);
  const again = await claim(pg, phone, "HALA-BASIC3");
  assert.equal(again.ok, false);
  if (!again.ok) assert.equal(again.reason, undefined);
  await sql.query(`insert into souq_accounts (phone, secret, data) values ($1, '', '{}'::jsonb)`, [phone]);
  await eraseAccountData(sql, phone);
  assert.equal((await sql.query(`select phone from souq_accounts where phone = $1`, [phone])).length, 0);
  const kept = await sql.query<{ code: string }>(`select code from souq_promo_uses where phone = $1`, [phone]);
  assert.equal(kept.length, 1);
  assert.equal(kept[0]?.code, "HALA-BASIC3");
  const rejoined = await claim(pg, phone, "hala-basic3");
  assert.equal(rejoined.ok, false);
  assert.equal((await sql.query(`select code from souq_promo_uses where phone = $1`, [phone])).length, 1);
});

test("a plan step without the pending cookie changes nothing", async () => {
  const { sql } = await openPg();
  const phone = "+962795000010";
  const token = "a".repeat(40);
  const hash = await pendingDigest(token);
  await sql.query(
    `insert into souq_pending (phone, password_hash, profile, expires_at, token_hash)
     values ($1, 'hash', '{"shopName":"Old"}'::jsonb, now() + interval '30 minutes', $2)`,
    [phone, hash],
  );
  assert.equal((await readGuardedPending(sql, phone, undefined)).ok, false);
  assert.equal((await readGuardedPending(sql, phone, "b".repeat(40))).ok, false);
  const wrongWrite = await savePendingProfile(sql, phone, "not-the-hash", JSON.stringify({ shopName: "Hacked" }));
  assert.equal(wrongWrite.ok, false);
  const still = await sql.query<{ profile: unknown }>(`select profile from souq_pending where phone = $1`, [phone]);
  assert.equal(shopName(still[0]?.profile), "Old");

  const gate = await readGuardedPending(sql, phone, token);
  assert.equal(gate.ok, true);
  if (!gate.ok) return;
  const saved = await savePendingProfile(sql, phone, gate.tokenHash, JSON.stringify({ shopName: "New" }));
  assert.equal(saved.ok, true);
  const next = await sql.query<{ profile: unknown }>(`select profile from souq_pending where phone = $1`, [phone]);
  assert.equal(shopName(next[0]?.profile), "New");

  const sync = readFileSync(new URL("./souq-sync.ts", import.meta.url), "utf8");
  const plan = sync.slice(sync.indexOf("export const setSouqSignupPlan"), sync.indexOf("export const sendSouqOtp"));
  assert.match(plan, /hitRate\(sql, `ip:plan:\$\{ip\}`, 20, 3600\)/);
  assert.match(plan, /hitRate\(sql, `phone:plan:\$\{data\.phone\}`, 10, 3600\)/);
  assert.match(plan, /readGuardedPending/);
  assert.match(plan, /savePendingProfile/);
  assert.equal(plan.includes("update souq_pending set profile"), false);
  const cookie = sync.slice(sync.indexOf("function setPendingCookie"), sync.indexOf("function clearPendingCookie"));
  assert.match(cookie, /httpOnly: true/);
  assert.match(cookie, /secure: cookieSecure\(\)/);
  assert.match(cookie, /sameSite: "lax"/);
  assert.match(cookie, /PENDING_COOKIE/);
  const verify = sync.slice(sync.indexOf("export const verifySouqOtp"), sync.indexOf("export const claimSouq"));
  assert.match(verify, /claimPromoUse\(trx/);
  assert.match(verify, /clearPendingCookie\(s\)/);
  assert.equal(verify.includes("on conflict (code, phone) do nothing"), false);
  const grant = readFileSync(new URL("./promo-grant.ts", import.meta.url), "utf8");
  assert.match(grant, /pg_advisory_xact_lock\(hashtext\(\$\{`souq-promo:\$\{promo\.code\}`\}\)\)/);
  const otp = readFileSync(new URL("../routes/otp.tsx", import.meta.url), "utf8");
  assert.match(otp, /This code has been fully used\./);
  assert.match(otp, /هذا الرمز استُخدم بالكامل\./);
  assert.equal(readFileSync(new URL("./account-delete.ts", import.meta.url), "utf8").includes("souq_promo_uses"), false);
});

test("reloading one shop adds one view an hour, and a made-up slug adds nothing", async () => {
  const { sql } = await openPg();
  const ends = Date.now() + 30 * 86400000;
  await sql.query(
    `insert into souq_accounts (phone, secret, data, role, shop_slug, plan)
     values ($1, '', $2::jsonb, 'seller', 'hala-kitchen', 'basic'),
            ($3, '', $4::jsonb, 'seller', 'hidden-stall', 'basic')`,
    [
      "+962791234567",
      JSON.stringify({ whatsappPhone: "+962791234567", planEnds: ends }),
      "+962798765432",
      JSON.stringify({ whatsappPhone: "+962798765432", planEnds: ends }),
    ],
  );
  await sql.query(
    `insert into souq_shops (slug, owner_phone, name, plan, publishable, hidden, demo, name_hold)
     values ('hala-kitchen', '+962791234567', 'Hala', 'basic', true, false, false, false),
            ('hidden-stall', '+962798765432', 'Hidden', 'basic', true, true, false, false)`,
  );
  const hits = new Map<string, number>();
  const seen: Array<[number, number]> = [];
  const allow = async (bucket: string, limit: number, windowSeconds: number) => {
    seen.push([limit, windowSeconds]);
    const next = (hits.get(bucket) ?? 0) + 1;
    hits.set(bucket, next);
    return next <= limit;
  };
  let views = 0;
  for (let i = 0; i < 50; i += 1) views = await countPublicView(sql, "hala-kitchen", "203.0.113.8", allow);
  assert.equal(views, 1);
  assert.deepEqual(seen[0], [1, 3600]);
  assert.deepEqual(seen[1], [300, 86400]);
  assert.equal(seen.filter((item) => item[0] === 1).length, 50);
  const made = await countPublicView(sql, "not-a-real-stall", "203.0.113.8", allow);
  assert.equal(made, 0);
  assert.equal((await sql.query(`select shop_slug from souq_views where shop_slug = 'not-a-real-stall'`)).length, 0);
  const hidden = await countPublicView(sql, "hidden-stall", "203.0.113.8", allow);
  assert.equal(hidden, 0);
  assert.equal((await sql.query(`select shop_slug from souq_views where shop_slug = 'hidden-stall'`)).length, 0);
  const row = await sql.query<{ views: number }>(`select views from souq_views where shop_slug = 'hala-kitchen'`);
  assert.equal(Number(row[0]?.views), 1);
});

test("pending-token and username migrations apply twice, and duplicates skip the index", async () => {
  const names = migrationNames();
  assert.ok(names.includes("0017_pending_token.sql"));
  assert.ok(names.includes("0018_username_index_check.sql"));
  const fresh = await openPg();
  await fresh.pg.exec(readFileSync(join(process.cwd(), "migrations/0017_pending_token.sql"), "utf8"));
  await fresh.pg.exec(readFileSync(join(process.cwd(), "migrations/0018_username_index_check.sql"), "utf8"));
  const column = await fresh.sql.query(
    `select column_name from information_schema.columns where table_name = 'souq_pending' and column_name = 'token_hash'`,
  );
  assert.equal(column.length, 1);
  const indexed = await fresh.sql.query(`select indexname from pg_indexes where indexname = 'souq_accounts_username_key'`);
  assert.equal(indexed.length, 1);
  assert.equal(await duplicateUsernameCount(fresh.sql), 0);
  const quiet: string[] = [];
  const log = console.log;
  console.log = (...args: unknown[]) => {
    quiet.push(args.map(String).join(" "));
  };
  try {
    assert.equal(await logDuplicateUsernames(fresh.sql), 0);
  } finally {
    console.log = log;
  }
  assert.equal(quiet.some((line) => line.startsWith("[souq] duplicate usernames:")), false);

  const before = names.filter((name) => name < "0013_reserved_brand.sql");
  const dup = await openPg(before);
  await dup.sql.query(
    `insert into souq_accounts (phone, secret, data) values
      ('+962796000001', '', '{"username":"Lina"}'::jsonb),
      ('+962796000002', '', '{"username":" lina "}'::jsonb)`,
  );
  const rest = names.filter((name) => name >= "0013_reserved_brand.sql");
  const dir = join(process.cwd(), "migrations");
  for (const name of rest) await dup.pg.exec(readFileSync(join(dir, name), "utf8"));
  await dup.pg.exec(readFileSync(join(dir, "0018_username_index_check.sql"), "utf8"));
  assert.equal((await dup.sql.query(`select indexname from pg_indexes where indexname = 'souq_accounts_username_key'`)).length, 0);
  const users = await dup.sql.query<{ username: string }>(`select data->>'username' as username from souq_accounts order by phone`);
  assert.deepEqual(users.map((row) => row.username), ["Lina", " lina "]);
  assert.equal(await duplicateUsernameCount(dup.sql), 1);
  const lines: string[] = [];
  console.log = (...args: unknown[]) => {
    lines.push(args.map(String).join(" "));
  };
  try {
    assert.equal(await logDuplicateUsernames(dup.sql), 1);
  } finally {
    console.log = log;
  }
  assert.ok(lines.includes("[souq] duplicate usernames: 1"));

  const existingNames = names.filter((name) => name < "0017_pending_token.sql");
  const existing = await openPg(existingNames);
  await existing.pg.exec(readFileSync(join(dir, "0017_pending_token.sql"), "utf8"));
  await existing.pg.exec(readFileSync(join(dir, "0018_username_index_check.sql"), "utf8"));
  await existing.pg.exec(readFileSync(join(dir, "0017_pending_token.sql"), "utf8"));
  await existing.pg.exec(readFileSync(join(dir, "0018_username_index_check.sql"), "utf8"));
  assert.equal(
    (await existing.sql.query(`select column_name from information_schema.columns where table_name = 'souq_pending' and column_name = 'token_hash'`)).length,
    1,
  );

  const notice = readFileSync(join(dir, "0018_username_index_check.sql"), "utf8");
  assert.match(notice, /raise notice 'duplicate usernames: %', n/);
  assert.match(notice, /create unique index if not exists souq_accounts_username_key/);
  const db = readFileSync(new URL("./db.ts", import.meta.url), "utf8");
  assert.ok(db.indexOf("await runUsernameCheck(sql)") > db.indexOf("await runPhoneSweep(bound)"));
  assert.match(db, /await runPhoneSweep\(sql\);\s*await runUsernameCheck\(sql\)/);
});
