import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { shopShareUrl, usableShopSlug } from "./shop-slug.ts";
import { slugHasPhone } from "./site.ts";

test("a share link never uses a phone slug", () => {
  assert.equal(shopShareUrl("stall-790000001"), "");
  assert.equal(shopShareUrl(""), "");
  assert.equal(usableShopSlug("stall-790000001"), "");
  const url = shopShareUrl("hala-kitchen");
  assert.match(url, /\/shop\/hala-kitchen$/);
  assert.equal(slugHasPhone("hala-kitchen"), false);
  assert.equal(url.includes("790000001"), false);
  const arabic = shopShareUrl("مطبخ-هالة");
  assert.equal(decodeURIComponent(arabic.split("/shop/")[1] ?? ""), "مطبخ-هالة");
});

test("a phone address becomes the shop name, and a rename keeps that address", async () => {
  const { PGlite } = await import("@electric-sql/pglite");
  const { readdir, readFile } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const { resolveSellerShareSlug } = await import("./shop-slug.ts");
  const pg = new PGlite();
  await pg.waitReady;
  const dir = join(process.cwd(), "migrations");
  const files = (await readdir(dir)).filter((name) => name.endsWith(".sql")).sort();
  for (const name of files) await pg.exec(await readFile(join(dir, name), "utf8"));
  const phone = "+962790000001";
  const old = "stall-790000001";
  await pg.query(
    `insert into souq_accounts (phone, secret, data, role, shop_slug, phone_verified)
     values ($1, '', $2::jsonb, 'seller', $3, true)`,
    [phone, JSON.stringify({ username: "hala", displayName: "Hala Kitchen", shopName: "Hala Kitchen" }), old],
  );
  await pg.query(
    `insert into souq_shops (slug, owner_phone, name, publishable, name_hold) values ($1, $2, 'Hala Kitchen', true, false)`,
    [old, phone],
  );
  const owner = { phone, shop_slug: old, shopName: "Hala Kitchen", displayName: "Hala Kitchen", username: "hala" };
  let slug = "";
  await pg.transaction(async (tx) => {
    slug = await resolveSellerShareSlug(
      { query: async <T>(text: string, params: unknown[] = []) => (await tx.query(text, params)).rows as T[] },
      owner,
    );
  });
  assert.equal(slug, "hala-kitchen");
  assert.equal(slugHasPhone(slug), false);
  assert.equal(shopShareUrl(slug).includes("790000001"), false);
  await pg.query(`update souq_shops set name = 'Hala Oven' where owner_phone = $1`, [phone]);
  let again = "";
  await pg.transaction(async (tx) => {
    again = await resolveSellerShareSlug(
      { query: async <T>(text: string, params: unknown[] = []) => (await tx.query(text, params)).rows as T[] },
      { ...owner, shop_slug: slug, shopName: "Hala Oven", displayName: "Hala Oven" },
    );
  });
  assert.equal(again, "hala-kitchen");
  const stored = await pg.query<{ slug: string }>(`select slug from souq_shops where owner_phone = $1`, [phone]);
  assert.equal(stored.rows[0]?.slug, "hala-kitchen");
});

test("an Arabic shop name gets an Arabic address", async () => {
  const { PGlite } = await import("@electric-sql/pglite");
  const { readdir, readFile } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const { resolveSellerShareSlug } = await import("./shop-slug.ts");
  const pg = new PGlite();
  await pg.waitReady;
  const dir = join(process.cwd(), "migrations");
  const files = (await readdir(dir)).filter((name) => name.endsWith(".sql")).sort();
  for (const name of files) await pg.exec(await readFile(join(dir, name), "utf8"));
  const phone = "+962790000002";
  const old = "stall-790000002";
  await pg.query(
    `insert into souq_accounts (phone, secret, data, role, shop_slug, phone_verified)
     values ($1, '', $2::jsonb, 'seller', $3, true)`,
    [phone, JSON.stringify({ username: "matbakh", displayName: "مطبخ هالة", shopName: "مطبخ هالة" }), old],
  );
  await pg.query(
    `insert into souq_shops (slug, owner_phone, name, publishable, name_hold) values ($1, $2, 'مطبخ هالة', true, false)`,
    [old, phone],
  );
  let slug = "";
  await pg.transaction(async (tx) => {
    slug = await resolveSellerShareSlug(
      { query: async <T>(text: string, params: unknown[] = []) => (await tx.query(text, params)).rows as T[] },
      { phone, shop_slug: old, shopName: "مطبخ هالة", displayName: "مطبخ هالة", username: "matbakh" },
    );
  });
  assert.equal(slug, "مطبخ-هالة");
  assert.equal(slugHasPhone(slug), false);
  assert.equal(decodeURIComponent(shopShareUrl(slug).split("/shop/")[1] ?? ""), "مطبخ-هالة");
});

test("the seller share card copies the full name address and drops the QR label", () => {
  const seller = readFileSync(new URL("../routes/seller.tsx", import.meta.url), "utf8");
  const share = seller.slice(seller.indexOf("function StallShare"));
  assert.equal(seller.includes("QR code"), false);
  assert.equal(seller.includes("Shop link · رابط الدكان"), true);
  assert.equal(seller.includes("Your shop link is being set up"), true);
  assert.equal(seller.includes("رابط دكانك قيد التجهيز"), true);
  assert.equal(seller.includes("ensureShopSlug"), true);
  assert.equal(share.includes("slugForSeller"), false);
  assert.equal(share.includes("shopSlugSeed"), false);
  assert.match(share, /navigator\.share\(\{ title: shopName, url \}\)/);
  assert.equal(share.includes("shopShareUrl"), true);
  assert.equal(share.includes("`/shop/${"), false);
  const desk = readFileSync(new URL("../routes/desk.tsx", import.meta.url), "utf8");
  assert.equal(desk.includes("slugForSeller"), false);
  assert.equal(desk.includes("usableShopSlug"), true);
  const page = readFileSync(new URL("../components/shop-page.tsx", import.meta.url), "utf8");
  assert.equal(page.includes("shopShareUrl"), true);
  assert.equal(page.includes("absoluteUrl(`/shop/"), false);
});
