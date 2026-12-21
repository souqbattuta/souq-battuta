import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { eraseAccountData } from "./account-delete.ts";
import { giftBatchCounts, noteGiftHit, planCodeHash, previewPlanCode, redeemForSeller } from "./gift-codes.ts";
import { PROMO_CODES } from "./promo-codes.ts";

type Queryable = {
  query: (text: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
  transaction: <T>(fn: (tx: Queryable) => Promise<T>) => Promise<T>;
};

function asSql(queryable: { query: Queryable["query"] }) {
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

async function openPg() {
  const { PGlite } = await import("@electric-sql/pglite");
  const pg = new PGlite();
  await pg.waitReady;
  const dir = join(process.cwd(), "migrations");
  const names = readdirSync(dir).filter((name) => name.endsWith(".sql")).sort();
  for (const name of names) await pg.exec(readFileSync(join(dir, name), "utf8"));
  return { pg: pg as unknown as Queryable, sql: asSql(pg) };
}

const TEST_CODE = "sb-test pro 0001";

async function seller(sql: ReturnType<typeof asSql>, phone: string, slug: string, plan = "basic", ends = Date.now() - 1000) {
  await sql.query(
    `insert into souq_accounts (phone, secret, data, role, shop_slug, plan, phone_verified)
     values ($1, '', $2::jsonb, 'seller', $3, $4, true)`,
    [phone, JSON.stringify({ planEnds: ends }), slug, plan],
  );
  await sql.query(
    `insert into souq_shops (slug, owner_phone, name, plan, publishable, hidden, demo, name_hold)
     values ($1, $2, 'Test', $3, true, false, false, false)`,
    [slug, phone, plan],
  );
}

test("the gift batch is forty hashes and none are already used", async () => {
  const { sql } = await openPg();
  const counts = await giftBatchCounts(sql);
  assert.deepEqual(counts, { total: 40, used: 0, unused: 40, expired: 0 });
  const migration = readFileSync(join(process.cwd(), "migrations/0019_gift_codes.sql"), "utf8");
  const hashes = [...migration.matchAll(/'([a-f0-9]{64})'/g)].map((item) => item[1]);
  assert.equal(new Set(hashes).size, 40);
  assert.equal(migration.includes("'pro'"), true);
  assert.equal((migration.match(/'pro'/g) ?? []).length, 20);
  assert.equal((migration.match(/'premium'/g) ?? []).length, 20);
  const known = new Set(PROMO_CODES.map((item) => createHash("sha256").update(item.code.replace(/[^A-Z0-9]/gi, "").toUpperCase()).digest("hex")));
  assert.ok(hashes.every((hash) => !known.has(hash)));
  const roots = ["src/lib", "src/routes", "src/components"];
  for (const root of roots) {
    const files = readdirSync(join(process.cwd(), root), { recursive: true }) as string[];
    for (const file of files) {
      if (!file.endsWith(".ts") && !file.endsWith(".tsx")) continue;
      const text = readFileSync(join(process.cwd(), root, file), "utf8");
      assert.ok(hashes.every((hash) => !text.includes(hash)), file);
    }
  }
});

test("a made-up gift code updates the seller on the server, and the next seller is told it was used", async () => {
  const { pg, sql } = await openPg();
  const hash = planCodeHash(TEST_CODE);
  await sql.query(
    `insert into souq_gift_codes (code_hash, plan, months, max_uses, expires_at, batch)
     values ($1, 'pro', 1, 1, '2027-06-30 23:59:59+03', 'local-test')`,
    [hash],
  );
  const first = "+962790010001";
  const second = "+962790010002";
  await seller(sql, first, "gift-one");
  await seller(sql, second, "gift-two");
  const saved = await pg.transaction((tx) => redeemForSeller(asSql(tx), first, "SB-TEST PRO-0001"));
  assert.equal(saved.ok, true);
  if (saved.ok) assert.equal(saved.plan, "pro");
  const again = await sql.query<{ plan: string; ends: number; shop: string }>(
    `select a.plan, (a.data->>'planEnds')::bigint as ends, s.plan as shop
     from souq_accounts a join souq_shops s on s.owner_phone = a.phone where a.phone = $1`,
    [first],
  );
  assert.equal(again[0]?.plan, "pro");
  assert.equal(again[0]?.shop, "pro");
  assert.ok(Number(again[0]?.ends) > Date.now());
  const other = await pg.transaction((tx) => redeemForSeller(asSql(tx), second, "sbtestpro0001"));
  assert.equal(other.ok, false);
  if (!other.ok) assert.equal(other.error, "used");
  await eraseAccountData(sql, first);
  assert.equal((await sql.query(`select phone from souq_gift_code_uses where code_hash = $1`, [hash])).length, 1);
  const rejoined = await pg.transaction((tx) => redeemForSeller(asSql(tx), first, TEST_CODE));
  assert.equal(rejoined.ok, false);
});

test("a lower code is refused, an expired code is refused, and the old promo codes still grant", async () => {
  const { pg, sql } = await openPg();
  const hash = planCodeHash("LOWER-CODE-1");
  await sql.query(
    `insert into souq_gift_codes (code_hash, plan, months, max_uses, batch)
     values ($1, 'pro', 1, 1, 'local-test')`,
    [hash],
  );
  const phone = "+962790010003";
  await seller(sql, phone, "gift-high", "premium", Date.now() + 10 * 86400000);
  const lower = await pg.transaction((tx) => redeemForSeller(asSql(tx), phone, "lower-code-1"));
  assert.equal(lower.ok, false);
  if (!lower.ok) assert.equal(lower.error, "higher");
  assert.equal((await sql.query(`select phone from souq_gift_code_uses where code_hash = $1`, [hash])).length, 0);
  const expiredHash = planCodeHash("OLD-CODE-1");
  await sql.query(
    `insert into souq_gift_codes (code_hash, plan, months, max_uses, expires_at, batch)
     values ($1, 'premium', 1, 1, now() - interval '1 day', 'local-test')`,
    [expiredHash],
  );
  const basic = "+962790010004";
  await seller(sql, basic, "gift-basic", "basic", 0);
  const expired = await pg.transaction((tx) => redeemForSeller(asSql(tx), basic, "old code 1"));
  assert.equal(expired.ok, false);
  if (!expired.ok) assert.equal(expired.error, "expired");
  const premium = await pg.transaction((tx) => redeemForSeller(asSql(tx), basic, "test-premium"));
  assert.equal(premium.ok, true);
  if (premium.ok) assert.equal(premium.plan, "premium");
  const row = await sql.query<{ plan: string; months: number }>(`select plan, months from souq_promo_uses where phone = $1`, [basic]);
  assert.equal(row[0]?.plan, "premium");
  assert.equal(Number(row[0]?.months), 1);
  const freePhone = "+962790010005";
  await seller(sql, freePhone, "gift-free", "free", 0);
  const free = await pg.transaction((tx) => redeemForSeller(asSql(tx), freePhone, "hala-free6"));
  assert.equal(free.ok, true);
  if (free.ok) assert.equal(free.plan, "free");
  const dashed = await previewPlanCode(sql, "TEST-PREMIUM");
  assert.equal(dashed.ok, true);
  if (dashed.ok) assert.equal(dashed.plan, "premium");
});

test("eleven wrong tries in an hour are refused on the eleventh", async () => {
  const { sql } = await openPg();
  const phone = "+962790010099";
  for (let i = 0; i < 10; i += 1) {
    assert.equal(await noteGiftHit(sql, `phone:gift:${phone}`, 10, 3600), true);
  }
  assert.equal(await noteGiftHit(sql, `phone:gift:${phone}`, 10, 3600), false);
  for (let i = 0; i < 30; i += 1) assert.equal(await noteGiftHit(sql, "ip:gift:203.0.113.8", 30, 3600), true);
  assert.equal(await noteGiftHit(sql, "ip:gift:203.0.113.8", 30, 3600), false);
  const seller = readFileSync(new URL("../routes/seller.tsx", import.meta.url), "utf8");
  const board = seller.slice(seller.indexOf("function UpgradeCode"), seller.indexOf("function BillingBanner"));
  assert.match(board, /Too many tries\. Try again later\./);
  assert.match(board, /محاولات كثيرة، جرّب لاحقاً\./);
  assert.match(board, /That code was already used\./);
  assert.match(board, /هذا الرمز مستخدم\./);
  assert.match(board, /That code has expired\./);
  assert.match(board, /هذا الرمز منتهي\./);
  assert.match(board, /That code is not valid\./);
  assert.match(board, /الرمز غير صحيح\./);
  assert.match(board, /Your plan is already higher than this code\. · خطتك أعلى من هذا الرمز\./);
  assert.match(board, /PRO-XXXX-XXXX-XXXX-XXXX/);
  assert.equal(board.includes("TEST-BASIC"), false);
  assert.match(board, /getSouqMe/);
  const session = readFileSync(new URL("./session.ts", import.meta.url), "utf8");
  const local = session.slice(session.indexOf("redeemPlanCode:"), session.indexOf("notePayment"));
  assert.equal(local.includes("sellerPlan"), false);
  assert.equal(local.includes("checkPromo"), false);
  const sync = readFileSync(new URL("./souq-sync.ts", import.meta.url), "utf8");
  const fn = sync.slice(sync.indexOf("export const redeemPlanCode"), sync.indexOf("export const sendSouqOtp"));
  assert.match(fn, /noteGiftHit\(sql, `ip:gift:\$\{ip\}`, 30, 3600\)/);
  assert.match(fn, /noteGiftHit\(sql, `phone:gift:\$\{phone\}`, 10, 3600\)/);
  assert.match(fn, /redeemForSeller/);
  assert.equal(fn.includes("console.log"), false);
  assert.equal(fn.includes("console.info"), false);
  assert.equal(readFileSync(new URL("./account-delete.ts", import.meta.url), "utf8").includes("souq_gift_code_uses"), false);
  const admin = readFileSync(new URL("../routes/admin.tsx", import.meta.url), "utf8");
  const gift = admin.slice(admin.indexOf("Gift codes"));
  assert.match(gift, /gift-2026-11/);
  assert.equal(gift.includes("code_hash"), false);
  assert.equal(gift.includes("phone"), false);
});
