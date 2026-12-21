import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { productMatches, shopItemHit } from "./shop-search.ts";

const row = (over: Partial<Parameters<typeof shopItemHit>[0]> = {}) => ({
  name: "Item",
  nameAr: "صنف",
  desc: "plain",
  descAr: "وصف",
  group: "Menu",
  groupAr: "قائمة",
  ...over,
});

test("a premium shop of 10 items filters by part of a name in English or Arabic", () => {
  const products = Array.from({ length: 10 }, (_, index) =>
    row(
      index === 3
        ? { name: "Knafeh tray", nameAr: "صينية كُنَافَة", desc: "Sweet cheese", descAr: "جبن" }
        : index === 7
          ? { name: "Linen cloth", nameAr: "قماش", desc: "A summer weave", descAr: "نسيج", group: "Clothes", groupAr: "ملابس" }
          : { name: `Item ${index}`, nameAr: `صنف ${index}` },
    ),
  );
  assert.equal(products.filter((product) => shopItemHit(product, "")).length, 10);
  assert.deepEqual(
    products.filter((product) => shopItemHit(product, "knaf")).map((product) => product.name),
    ["Knafeh tray"],
  );
  assert.deepEqual(
    products.filter((product) => shopItemHit(product, "كنافة")).map((product) => product.name),
    ["Knafeh tray"],
  );
  assert.deepEqual(
    products.filter((product) => shopItemHit(product, "ملابس")).map((product) => product.name),
    ["Linen cloth"],
  );
  assert.equal(products.filter((product) => shopItemHit(product, "zzzz-no-item")).length, 0);
  assert.equal(shopItemHit(row({ name: "Party tray" }), "art"), true);
  assert.equal(productMatches(row({ name: "Party tray" }), "art"), false);
  assert.equal(productMatches(row({ nameAr: "كنافة" }), "knafeh"), true);
});

test("the shop page keeps search on Premium and opens a size chart in the photo frame", () => {
  const page = readFileSync(new URL("../components/shop-page.tsx", import.meta.url), "utf8");
  const catalog = readFileSync(new URL("./public-catalog.ts", import.meta.url), "utf8");
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  assert.match(page, /shop\.plan === "premium" && \([\s\S]*?Search this shop · دوّر بالدكان/);
  assert.match(page, /ما في أصناف مطابقة\./);
  assert.match(page, /No items match\./);
  assert.match(page, /shopItemHit/);
  assert.match(page, /shot\.chart \? \([\s\S]*?Size chart · جدول المقاسات/);
  assert.match(catalog, /body\.chart/);
  assert.match(css, /\.stall-item-search input\{[^}]*min-height:44px/);
  assert.match(css, /\.stall-chart-btn\{[^}]*min-height:44px/);
  assert.equal(page.includes("productMatches"), false);
});
