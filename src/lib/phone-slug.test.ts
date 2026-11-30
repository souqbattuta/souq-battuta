import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { deleteConfirmedAccount } from "./account-delete.ts";
import { pageRobots } from "./site.ts";

const passwordMatches = async (password: string, hash: string) => password === hash;
const codeMatches = (code: string, salt: string, digest: string) => digest === `${salt}:${code}`;

async function openPg() {
  const { PGlite } = await import("@electric-sql/pglite");
  const pg = new PGlite();
  await pg.waitReady;
  const dir = join(process.cwd(), "migrations");
  const files = readdirSync(dir).filter((name) => name.endsWith(".sql")).sort();
  for (const name of files) await pg.exec(readFileSync(join(dir, name), "utf8"));
  const again = readFileSync(join(dir, "0016_slug_tombstones.sql"), "utf8");
  await pg.exec(again);
  return {
    pg,
    sql: {
      query: async <T>(text: string, params: unknown[] = []) => (await pg.query(text, params)).rows as T[],
    },
  };
}

test("a phone shop link is not a public redirect, and it is noindex", () => {
  const start = readFileSync(new URL("../start.ts", import.meta.url), "utf8");
  assert.equal(start.includes("lookupSlugRedirect"), false);
  assert.equal(start.includes("movedShopUrl"), false);
  const sync = readFileSync(new URL("./souq-sync.ts", import.meta.url), "utf8");
  const shop = sync.slice(sync.indexOf("export const getPublicShop"), sync.indexOf("export const requestAccountDeleteCode"));
  assert.equal(shop.includes("lookupSlugRedirect"), false);
  assert.match(shop, /ownerPhoneSlug/);
  assert.match(shop, /slugHasPhone\(data\.slug\)/);
  const short = readFileSync(new URL("../routes/s.$slug.tsx", import.meta.url), "utf8");
  assert.match(short, /slugHasPhone/);
  assert.match(short, /notFound\(\)/);
  const prev = process.env.SITE_URL;
  process.env.SITE_URL = "https://souqbattuta.com";
  try {
    assert.equal(pageRobots("/shop/stall-791111111"), "noindex, nofollow");
    assert.equal(pageRobots("/shop/stall-791111111/i/bread"), "noindex, nofollow");
    assert.equal(pageRobots("/s/stall-791111111"), "noindex, nofollow");
    assert.equal(pageRobots("/shop/hala-kitchen"), "index, follow");
  } finally {
    if (prev === undefined) delete process.env.SITE_URL;
    else process.env.SITE_URL = prev;
  }
});

test("only the signed-in owner can leave an old phone link", async () => {
  const { sql } = await openPg();
  const { ownerPhoneSlug, lookupSlugRedirect } = await import("./shop-slug.ts");
  const owner = "+962791111111";
  await sql.query(
    `insert into souq_accounts (phone, secret, password_hash, data, must_reset, phone_verified, role, shop_slug)
     values ($1, '', 'x', '{"username":"hala"}'::jsonb, false, true, 'seller', 'hala-kitchen')`,
    [owner],
  );
  await sql.query(
    `insert into souq_shops (slug, owner_phone, name, publishable) values ('hala-kitchen', $1, 'Hala Kitchen', true)`,
    [owner],
  );
  await sql.query(`insert into souq_slug_redirects (old_slug, slug) values ('stall-791111111', 'hala-kitchen')`);
  assert.equal(await lookupSlugRedirect(sql, "stall-791111111"), "hala-kitchen");
  assert.equal(await ownerPhoneSlug(sql, "stall-791111111", ""), "");
  assert.equal(await ownerPhoneSlug(sql, "stall-791111111", "+962790000000"), "");
  assert.equal(await ownerPhoneSlug(sql, "stall-791111111", owner), "hala-kitchen");
  assert.equal(await ownerPhoneSlug(sql, "hala-kitchen", owner), "");
});

test("deleting a shop retires its slug, reports and orders", async () => {
  const { pg, sql } = await openPg();
  const seller = "+962791110009";
  const wa = seller;
  await sql.query(
    `insert into souq_accounts (phone, secret, password_hash, data, must_reset, phone_verified, role, shop_slug, plan)
     values ($1, '', 'secret12', $2::jsonb, false, true, 'seller', 'namo-shop', 'basic')`,
    [seller, JSON.stringify({ username: "Namo Shop", whatsappPhone: wa })],
  );
  await sql.query(
    `insert into souq_shops (slug, owner_phone, name, plan, hidden, publishable) values ('namo-shop', $1, 'Namo Shop', 'basic', false, true)`,
    [seller],
  );
  await sql.query(
    `insert into souq_hello_posts (id, shop_slug, owner_phone, text, expires_at, edit_until)
     values ('hello-namo', 'namo-shop', $1, 'out', now() + interval '1 day', now() + interval '1 hour')`,
    [seller],
  );
  await sql.query(
    `insert into souq_orders (id, shop_slug, buyer_phone, status, product_name, address_name)
     values ('ord-old', 'namo-shop', '+962790000333', 'done', 'Bread', 'Sweifieh home')`,
  );
  await sql.query(
    `insert into souq_reports (id, target_type, target_id, reporter_phone, reason) values
     ('rep-shop', 'shop', 'namo-shop', '+962790000222', 'shop'),
     ('rep-hello', 'hello', 'hello-namo', '+962790000222', 'post')`,
  );
  await sql.query(
    `insert into souq_otp (phone, code_hash, salt, expires_at, attempts, purpose)
     values ($1, 'salt:654321', 'salt', now() + interval '5 minutes', 0, 'delete')`,
    [wa],
  );
  const gone = await deleteConfirmedAccount(sql, {
    phone: seller,
    username: "Namo Shop",
    password: "secret12",
    code: "654321",
    whatsapp: wa,
    passwordMatches,
    codeMatches,
  });
  assert.equal(gone.ok, true);
  const order = await sql.query<{ shop_slug: string; address_name: string; buyer_phone: string }>(
    `select shop_slug, address_name, buyer_phone from souq_orders where id = 'ord-old'`,
  );
  assert.match(order[0]?.shop_slug ?? "", /^deleted-[a-z]{10}$/);
  assert.equal(order[0]?.address_name, "");
  assert.equal(order[0]?.buyer_phone, "+962790000333");
  assert.equal((await sql.query(`select id from souq_reports`)).length, 0);
  const tomb = await sql.query<{ slug: string }>(
    `select slug from souq_slug_tombstones where slug = 'namo-shop' and released_at > now()`,
  );
  assert.equal(tomb.length, 1);

  const { assignShopSlug } = await import("./shop-slug.ts");
  const next = await pg.transaction(async (tx) => {
    const txsql = {
      query: async <T>(text: string, params: unknown[] = []) => (await tx.query(text, params)).rows as T[],
    };
    return assignShopSlug(txsql, ["Namo Shop"]);
  });
  assert.notEqual(next, "namo-shop");
  assert.match(next, /^namo-shop-[a-z]+$/);
  await sql.query(
    `insert into souq_accounts (phone, secret, password_hash, data, must_reset, phone_verified, role, shop_slug, plan)
     values ('+962791110010', '', 'x', '{"username":"namo2"}'::jsonb, false, true, 'seller', $1, 'basic')`,
    [next],
  );
  await sql.query(
    `insert into souq_shops (slug, owner_phone, name, plan, hidden) values ($1, '+962791110010', 'Namo Shop', 'basic', false)`,
    [next],
  );
  const fresh = await sql.query<{ slug: string; hidden: boolean }>(`select slug, hidden from souq_shops where slug = $1`, [next]);
  assert.equal(fresh[0]?.hidden, false);
  assert.equal((await sql.query(`select id from souq_reports where target_id = $1`, [next])).length, 0);
  assert.equal((await sql.query(`select id from souq_orders where shop_slug = $1`, [next])).length, 0);
  assert.equal((await sql.query(`select id from souq_orders where shop_slug = 'namo-shop'`)).length, 0);
});

test("a phone shop link 404s with no Location header", async () => {
  let up = false;
  try {
    up = (await fetch("http://127.0.0.1:8080/home")).ok;
  } catch {
    up = false;
  }
  if (!up) return;
  for (const path of ["/shop/stall-791111111", "/shop/stall-791111111?lang=ar", "/s/stall-791111111", "/shop/stall-791111111/i/bread"]) {
    const res = await fetch(`http://127.0.0.1:8080${path}`, { redirect: "manual" });
    assert.equal(res.status, 404, path);
    assert.equal(res.headers.get("location"), null, path);
    const robots = res.headers.get("x-robots-tag") || "";
    assert.match(robots, /noindex/, path);
    const html = await res.text();
    if (path.includes("lang=ar")) assert.match(html, /الدكان غير موجود/);
    else if (!path.startsWith("/s/")) assert.match(html, /Stall not found/);
  }
});
