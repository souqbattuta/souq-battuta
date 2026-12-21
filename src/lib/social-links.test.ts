import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { cleanStallSocials, normalizeSocialLink, publicSocialCards, socialRefuseCopy } from "./social-links.ts";

test("a saved Instagram link and a website drop tracking and stay https", () => {
  const ig = normalizeSocialLink("instagram", "https://instagram.com/hala?utm_source=ig&fbclid=abc");
  assert.equal(ig.ok, true);
  if (ig.ok) {
    assert.equal(ig.href.includes("utm_"), false);
    assert.equal(ig.href.includes("fbclid"), false);
    assert.match(ig.href, /^https:\/\/instagram\.com\/hala/);
  }
  const site = normalizeSocialLink("website", "hala-kitchen.com");
  assert.equal(site.ok, true);
  if (site.ok) assert.equal(site.href, "https://hala-kitchen.com/");
  const cards = publicSocialCards([
    { network: "instagram", href: "https://instagram.com/hala?gclid=1" },
    { network: "website", href: "https://hala-kitchen.com/menu" },
  ]);
  assert.equal(cards?.length, 2);
  assert.equal(cards?.[0]?.label, "Instagram");
  assert.equal(cards?.[1]?.network, "website");
  assert.equal(cards?.[1]?.label, "hala-kitchen.com");
});

test("bad links are refused in English and Arabic", () => {
  const refused = [
    normalizeSocialLink("instagram", "http://instagram.com/hala"),
    normalizeSocialLink("instagram", "javascript:alert(1)"),
    normalizeSocialLink("website", "https://127.0.0.1"),
    normalizeSocialLink("website", "https://souqbattuta.co"),
    normalizeSocialLink("facebook", "https://instagram.com/hala"),
  ];
  for (const row of refused) {
    assert.equal(row.ok, false);
    if (!row.ok) {
      assert.match(socialRefuseCopy(row.error, false), /https|not a public profile|not allowed/);
      assert.match(socialRefuseCopy(row.error, true), /https|ليس حساباً|غير مسموح/);
    }
  }
  assert.equal(normalizeSocialLink("website", "https://127.0.0.1").ok && false, false);
  const ip = normalizeSocialLink("website", "https://127.0.0.1");
  const lookalike = normalizeSocialLink("website", "https://souqbattuta.co");
  const mismatch = normalizeSocialLink("facebook", "https://www.instagram.com/hala");
  assert.equal(ip.ok, false);
  assert.equal(lookalike.ok, false);
  assert.equal(mismatch.ok, false);
  if (!ip.ok) assert.equal(socialRefuseCopy(ip.error, false), "That website address is not allowed.");
  if (!ip.ok) assert.equal(socialRefuseCopy(ip.error, true), "عنوان الموقع هذا غير مسموح.");
  if (!lookalike.ok) assert.equal(socialRefuseCopy(lookalike.error, true), "عنوان الموقع هذا غير مسموح.");
  if (!mismatch.ok) {
    assert.equal(socialRefuseCopy(mismatch.error, false), "That link is not a public profile on the network you chose.");
    assert.equal(socialRefuseCopy(mismatch.error, true), "هذا الرابط ليس حساباً عاماً على الشبكة اللي اخترتها.");
  }
  const http = normalizeSocialLink("instagram", "http://instagram.com/hala");
  const script = normalizeSocialLink("youtube", "javascript:alert(1)");
  if (!http.ok) assert.equal(socialRefuseCopy(http.error, false), "Use an https link.");
  if (!script.ok) assert.equal(socialRefuseCopy(script.error, true), "استخدم رابط https.");
});

test("at most three social accounts and one website", () => {
  const cleaned = cleanStallSocials([
    { network: "instagram", href: "https://instagram.com/a" },
    { network: "facebook", href: "https://facebook.com/b" },
    { network: "tiktok", href: "https://www.tiktok.com/@c" },
    { network: "snapchat", href: "https://snapchat.com/add/d" },
    { network: "website", href: "https://hala-kitchen.com" },
    { network: "website", href: "https://other.example" },
    { network: "instagram", href: "http://instagram.com/no" },
    { network: "youtube", href: "javascript:alert(1)" },
  ]);
  assert.equal(cleaned.filter((row) => row.network !== "website").length, 3);
  assert.equal(cleaned.filter((row) => row.network === "website").length, 1);
  assert.equal(cleaned.some((row) => row.href.startsWith("http://")), false);
  assert.equal(cleaned.some((row) => row.href.startsWith("javascript:")), false);
});

test("the desk does not call a social account verified, and the shop page opens links safely", () => {
  const seller = readFileSync(new URL("../routes/seller.tsx", import.meta.url), "utf8");
  const board = seller.slice(seller.indexOf("function SocialsBoard"));
  assert.match(board, /Added/);
  assert.match(board, /انضاف/);
  assert.match(board, /Website \(optional\) · الموقع الإلكتروني \(اختياري\)/);
  assert.equal(board.includes("Verified"), false);
  assert.equal(board.includes("موثّق"), false);
  assert.equal(board.includes("Verify"), false);
  assert.match(seller, /socialRefuseCopy/);
  const page = readFileSync(new URL("../components/shop-page.tsx", import.meta.url), "utf8");
  assert.match(page, /rel="noopener noreferrer nofollow ugc"/);
  assert.match(page, /target="_blank"/);
  assert.match(page, /stall-socials/);
  const catalog = readFileSync(new URL("./public-catalog.ts", import.meta.url), "utf8");
  assert.match(catalog, /stallSocials/);
  assert.match(catalog, /PLANS\[plan\]\.socials/);
  const sync = readFileSync(new URL("./souq-sync.ts", import.meta.url), "utf8");
  assert.match(sync, /stallSocials: z\.array\(z\.unknown\(\)\)\.max\(40\)/);
  assert.match(sync, /delete next\.stallSocials/);
  assert.match(sync, /cleanStallSocials/);
});
