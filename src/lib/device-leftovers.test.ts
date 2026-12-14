import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { wipeDeviceLeftovers } from "./device-session.ts";
import { readJoinPending, readSellerDraft, saveJoinPending, saveSellerDraft, type SellerDraft } from "./seller-draft.ts";

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    key(index: number) {
      return [...data.keys()][index] ?? null;
    },
    getItem(key: string) {
      return data.has(key) ? data.get(key)! : null;
    },
    setItem(key: string, value: string) {
      data.set(key, value);
    },
    removeItem(key: string) {
      data.delete(key);
    },
    clear() {
      data.clear();
    },
  };
}

function useMemory() {
  const local = memoryStorage();
  const session = memoryStorage();
  const deleted: string[] = [];
  Object.assign(globalThis, {
    localStorage: local,
    sessionStorage: session,
    indexedDB: {
      deleteDatabase(name: string) {
        deleted.push(name);
        return { onerror: null, onblocked: null };
      },
    },
  });
  return { local, session, deleted };
}

const draft = (phone: string, promoCode?: string): SellerDraft => ({
  phone,
  username: "hala",
  shopName: "Hala",
  address: "Jabal Amman",
  categories: ["food"],
  whatsappPhone: phone,
  promoCode,
  paymentRef: promoCode ? "CLIQ-9" : undefined,
});

test("sign-out clears signup leftovers and cached photos, and keeps the language", () => {
  const { local, session, deleted } = useMemory();
  local.setItem("souq-battuta-session", JSON.stringify({ state: { lang: "ar", signedIn: false } }));
  local.setItem("souq-seller-draft", JSON.stringify(draft("+962790000111", "HALA-FREE6")));
  session.setItem("souq-seller-draft", JSON.stringify(draft("+962790000111", "HALA-FREE6")));
  local.setItem("souq-join-pending", JSON.stringify({ phone: "+962790000111", promoCode: "HALA-FREE6", paymentRef: "CLIQ-9" }));
  session.setItem("souq-join-pending", JSON.stringify({ phone: "+962790000111" }));
  local.setItem("souq-src:cover", "https://media.example/secret.jpg");
  local.setItem("souq-frame:cover", "{\"x\":12}");
  local.setItem("souq-src:keep-out", "1");
  session.setItem("souq-account-deleted", "1");
  session.setItem("souq-pin-hint", "1");
  wipeDeviceLeftovers();
  assert.equal(local.getItem("souq-seller-draft"), null);
  assert.equal(session.getItem("souq-seller-draft"), null);
  assert.equal(local.getItem("souq-join-pending"), null);
  assert.equal(session.getItem("souq-join-pending"), null);
  assert.equal(local.getItem("souq-src:cover"), null);
  assert.equal(local.getItem("souq-frame:cover"), null);
  assert.equal(local.getItem("souq-src:keep-out"), null);
  assert.equal(deleted[0], "souq-images");
  assert.match(local.getItem("souq-battuta-session") ?? "", /"lang":"ar"/);
  assert.equal(session.getItem("souq-account-deleted"), "1");
  assert.equal(session.getItem("souq-pin-hint"), "1");
  const sessionSource = readFileSync(new URL("./session.ts", import.meta.url), "utf8");
  const signIn = sessionSource.slice(sessionSource.indexOf("signIn: async"), sessionSource.indexOf("dropSharedAccount:"));
  const drop = sessionSource.slice(sessionSource.indexOf("dropSharedAccount:"), sessionSource.indexOf("signOut:"));
  const signOut = sessionSource.slice(sessionSource.indexOf("signOut:"), sessionSource.indexOf("updateProfile:"));
  assert.match(signIn, /wipeDeviceLeftovers\(\)/);
  assert.match(drop, /wipeDeviceLeftovers\(\)/);
  assert.match(signOut, /wipeDeviceLeftovers\(\)/);
  assert.match(signOut, /dropSharedAccount/);
  const account = readFileSync(new URL("../routes/account.tsx", import.meta.url), "utf8");
  const deletedAt = account.indexOf("souq-account-deleted");
  const wipeAt = account.indexOf("wipeDeviceLeftovers()");
  const signOutAt = account.indexOf("signOut()", wipeAt);
  assert.ok(deletedAt >= 0 && deletedAt < wipeAt && wipeAt < signOutAt);
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const hint = css.slice(css.indexOf(".place-hint{"), css.indexOf(".place-results{"));
  assert.match(hint, /inset-inline:72px/);
  assert.equal(hint.includes("left:12px"), false);
  assert.match(css, /\.place-zoom\{[^}]*inset-inline-end:12px/);
});

test("a different phone starting sign-up drops the previous draft and pending code", () => {
  useMemory();
  saveSellerDraft(draft("+962791111111", "HALA-FREE6"));
  saveJoinPending({ phone: "+962791111111", promoCode: "HALA-FREE6", paymentRef: "CLIQ-9", whatsappPhone: "+962791111111" });
  saveSellerDraft(draft("+962792222222"));
  assert.equal(readSellerDraft()?.phone, "+962792222222");
  assert.equal(readSellerDraft()?.promoCode, undefined);
  assert.equal(readJoinPending(), null);
  assert.equal(localStorage.getItem("souq-join-pending"), null);
  saveJoinPending({ phone: "+962792222222", username: "hala" });
  saveSellerDraft(draft("+962792222222", "TEST-BASIC"));
  assert.equal(readJoinPending()?.phone, "+962792222222");
  assert.equal(readSellerDraft()?.promoCode, "TEST-BASIC");
});
