import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Shop } from "./data.ts";
import { SELLER_CATEGORY_IDS } from "./data.ts";
import { directoryGroups, directoryPreview } from "./all-directory.ts";
import { rankForYou } from "./shelves.ts";

const rank = { words: [] as string[], favorites: [] as string[], bookmarks: [] as string[], tieSeed: 1 };

function shop(partial: Partial<Shop> & Pick<Shop, "slug" | "category">): Shop {
  return {
    name: partial.slug,
    nameAr: partial.slug,
    area: "Sweifieh",
    areaAr: "الصويفية",
    plan: "basic",
    phone: "+962790000000",
    avatar: "/brand/shops/knafeh.jpg",
    products: [{ id: `${partial.slug}-p`, name: "Tray", nameAr: "صينية", price: 1, desc: "Rice", descAr: "رز", images: ["/brand/shops/knafeh.jpg"] }],
    mode: "inquire",
    km: 1,
    ...partial,
  };
}

test("All groups follow the category order and match each category count", () => {
  const both = shop({ slug: "both", category: "food", categories: ["food", "pets"], plan: "basic" });
  const pet = shop({ slug: "pet", category: "pets", plan: "premium" });
  const off = shop({ slug: "off", category: "misc", offAisle: true, plan: "premium" });
  const demo = shop({ slug: "demo", category: "beauty", demo: true, plan: "premium" });
  const muted = shop({ slug: "muted", category: "clothes", plan: "premium" });
  const shops = [both, pet, off, demo, muted];
  const groups = directoryGroups(shops, { ...rank, mutedStalls: ["muted"] });
  assert.deepEqual(groups.map((group) => group.id), [...SELLER_CATEGORY_IDS]);
  const food = groups.find((group) => group.id === "food")!;
  const pets = groups.find((group) => group.id === "pets")!;
  const misc = groups.find((group) => group.id === "misc")!;
  const beauty = groups.find((group) => group.id === "beauty")!;
  const clothes = groups.find((group) => group.id === "clothes")!;
  assert.equal(food.count, 1);
  assert.deepEqual(food.rows.map((row) => row.slug), ["both"]);
  assert.equal(pets.count, 2);
  assert.deepEqual(pets.rows.map((row) => row.slug), ["pet", "both"]);
  assert.equal(misc.count, 0);
  assert.deepEqual(misc.rows, []);
  assert.equal(beauty.count, 1);
  assert.deepEqual(beauty.rows, []);
  assert.equal(clothes.count, 1);
  assert.deepEqual(clothes.rows, []);
  assert.equal(off.slug, "off");
});

test("a directory row keeps a duck photo, and the plan is only the last tie", () => {
  const duck = shop({
    slug: "duck",
    category: "food",
    plan: "basic",
    avatar: "/brand/avatars/seller-duck.jpg?v=2",
    products: [{ id: "d", name: "Tray", nameAr: "صينية", price: 1, desc: "Rice", descAr: "رز", images: ["/brand/avatars/seller-duck.jpg?v=2"] }],
  });
  const premium = shop({ slug: "paid", category: "food", plan: "premium" });
  const followed = shop({ slug: "followed", category: "food", plan: "basic" });
  assert.equal(rankForYou([duck], rank).length, 0);
  const plain = directoryPreview([duck, premium, followed], "food", { ...rank, follows: ["followed"] });
  assert.equal(plain.count, 3);
  assert.equal(plain.more, false);
  assert.equal(plain.rows[0]?.slug, "followed");
  assert.deepEqual(directoryPreview([premium, duck], "food", rank).rows.map((row) => row.slug), ["paid", "duck"]);
});

test("See all stays hidden until a category has more than six shops", () => {
  const shops = Array.from({ length: 7 }, (_, index) => shop({ slug: `s${index}`, category: "jewelry", plan: index === 0 ? "premium" : "basic" }));
  const six = directoryPreview(shops.slice(0, 6), "jewelry", rank);
  const seven = directoryPreview(shops, "jewelry", rank);
  assert.equal(six.more, false);
  assert.equal(six.rows.length, 6);
  assert.equal(seven.more, true);
  assert.equal(seven.count, 7);
  assert.equal(seven.rows.length, 6);
  assert.equal(seven.rows[0]?.slug, "s0");
});

test("only the All category page swaps shelves for the directory", () => {
  const page = readFileSync(new URL("../routes/category.$id.tsx", import.meta.url), "utf8");
  const directory = readFileSync(new URL("../components/all-directory.tsx", import.meta.url), "utf8");
  assert.match(page, /const isAll = cat\.id === "all"/);
  assert.match(page, /isAll \?/);
  assert.match(page, /For You/);
  assert.match(page, /New Places/);
  assert.match(page, /Most Popular/);
  assert.match(page, /Near By/);
  assert.match(directory, /See all \(\$\{count\}\)/);
  assert.match(directory, /عرض الكل \(\$\{count\}\)/);
  assert.match(directory, /No shops in this category yet\./);
  assert.match(directory, /ما في دكاكين بهالقسم بعد\./);
  assert.match(directory, /Animal sales are prohibited\. Adopt, don't shop\./);
  assert.equal(directory.includes("For You"), false);
  assert.equal(directory.includes(".phone"), false);
});
