import { isReservedBrand } from "./reserved-brand.ts";

/** Public profile links. Website is separate from the three social accounts. */
export const SOCIAL_NETWORKS = ["instagram", "facebook", "tiktok", "snapchat", "youtube"] as const;

export type SocialNetwork = (typeof SOCIAL_NETWORKS)[number] | "website";

export type StallSocial = { network: SocialNetwork; href: string };

const HOSTS: Record<(typeof SOCIAL_NETWORKS)[number], string[]> = {
  instagram: ["instagram.com"],
  facebook: ["facebook.com", "fb.com", "fb.me"],
  tiktok: ["tiktok.com"],
  snapchat: ["snapchat.com"],
  youtube: ["youtube.com", "youtu.be"],
};

const NAMES: Record<(typeof SOCIAL_NETWORKS)[number], string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  snapchat: "Snapchat",
  youtube: "YouTube",
};

export type SocialRefuse = "https" | "network" | "website";

function isSocialNetwork(value: string): value is (typeof SOCIAL_NETWORKS)[number] {
  return (SOCIAL_NETWORKS as readonly string[]).includes(value);
}

function isIp(host: string) {
  const bare = host.replace(/^\[|\]$/g, "");
  if (bare.includes(":")) return true;
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(bare);
}

function stripTracking(url: URL) {
  for (const key of [...url.searchParams.keys()]) {
    if (/^utm_/i.test(key) || key.toLowerCase() === "fbclid" || key.toLowerCase() === "gclid") url.searchParams.delete(key);
  }
}

/** https link for one network, or a reason it was refused. Tracking params are removed. */
export function normalizeSocialLink(network: string, raw: unknown): { ok: true; href: string } | { ok: false; error: SocialRefuse } {
  const kind = String(network ?? "").trim().toLowerCase();
  if (kind !== "website" && !isSocialNetwork(kind)) return { ok: false, error: "network" };
  let text = String(raw ?? "").trim();
  if (!text || text.length > 300) return { ok: false, error: "https" };
  if (/^(javascript|data|http):/i.test(text)) return { ok: false, error: "https" };
  if (!/^https:\/\//i.test(text)) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(text)) return { ok: false, error: "https" };
    text = `https://${text}`;
  }
  if (text.length > 300) return { ok: false, error: "https" };
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { ok: false, error: "https" };
  }
  if (url.protocol !== "https:") return { ok: false, error: "https" };
  if (url.username || url.password) return { ok: false, error: "https" };
  stripTracking(url);
  const href = url.toString();
  if (href.length > 300) return { ok: false, error: "https" };
  const host = url.hostname.replace(/^www\./i, "").toLowerCase();
  if (kind === "website") {
    if (!host || host === "localhost" || host.endsWith(".localhost") || !host.includes(".")) return { ok: false, error: "website" };
    if (isIp(url.hostname) || isIp(host)) return { ok: false, error: "website" };
    if (isReservedBrand(host) || isReservedBrand(url.hostname)) return { ok: false, error: "website" };
    return { ok: true, href };
  }
  const allowed = HOSTS[kind];
  if (!allowed.some((item) => host === item || host.endsWith(`.${item}`))) return { ok: false, error: "network" };
  if (url.pathname.replace(/\/+$/, "").length <= 1) return { ok: false, error: "network" };
  return { ok: true, href };
}

/** At most three social accounts and one website. Invalid rows are dropped. */
export function cleanStallSocials(input: unknown): StallSocial[] {
  if (!Array.isArray(input)) return [];
  const socials: StallSocial[] = [];
  let website: StallSocial | null = null;
  for (const item of input) {
    if (!item || typeof item !== "object") continue;
    const row = item as { network?: unknown; href?: unknown };
    const network = String(row.network ?? "").trim().toLowerCase();
    const result = normalizeSocialLink(network, row.href);
    if (!result.ok) continue;
    if (network === "website") {
      if (!website) website = { network: "website", href: result.href };
      continue;
    }
    if (!isSocialNetwork(network) || socials.length >= 3) continue;
    if (socials.some((saved) => saved.href === result.href && saved.network === network)) continue;
    socials.push({ network, href: result.href });
  }
  return website ? [...socials, website] : socials;
}

export function socialHost(href: string) {
  try {
    return new URL(href).hostname.replace(/^www\./i, "");
  } catch {
    return "";
  }
}

export function publicSocialCards(input: unknown): { network: SocialNetwork; label: string; href: string }[] | undefined {
  const rows = cleanStallSocials(input);
  if (!rows.length) return undefined;
  return rows.map((row) => ({
    network: row.network,
    href: row.href,
    label: row.network === "website" ? socialHost(row.href) : NAMES[row.network],
  }));
}

export function socialRefuseCopy(error: SocialRefuse, ar: boolean) {
  if (error === "network") {
    return ar ? "هذا الرابط ليس حساباً عاماً على الشبكة اللي اخترتها." : "That link is not a public profile on the network you chose.";
  }
  if (error === "website") return ar ? "عنوان الموقع هذا غير مسموح." : "That website address is not allowed.";
  return ar ? "استخدم رابط https." : "Use an https link.";
}
