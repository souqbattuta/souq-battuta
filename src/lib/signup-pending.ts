export const PENDING_COOKIE = "souq_pending";

type PendingSql = {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
};

async function sha256(value: string) {
  const { createHash } = await import("node:crypto");
  return createHash("sha256").update(value).digest("hex");
}

export async function pendingDigest(token: string) {
  return sha256(token);
}

export async function pendingTokenMatches(cookie: string | undefined, tokenHash: string | null | undefined) {
  if (!cookie || cookie.length < 20 || !tokenHash) return false;
  const { timingSafeEqual } = await import("node:crypto");
  const next = Buffer.from(await sha256(cookie));
  const prev = Buffer.from(tokenHash);
  return next.length === prev.length && timingSafeEqual(next, prev);
}

/** Pending sign-up row, only when the caller's cookie matches the stored hash. */
export async function readGuardedPending(sql: PendingSql, phone: string, cookie: string | undefined) {
  const rows = await sql.query<{ profile: unknown; token_hash: string | null }>(
    `select profile, token_hash from souq_pending where phone = $1 and expires_at > now()`,
    [phone],
  );
  const row = rows[0];
  if (!row || !(await pendingTokenMatches(cookie, row.token_hash))) {
    return { ok: false as const, error: "missing" as const };
  }
  return { ok: true as const, profile: row.profile, tokenHash: row.token_hash as string };
}

/** Write the plan step only when the stored hash is the one we already checked. */
export async function savePendingProfile(sql: PendingSql, phone: string, tokenHash: string, profileJson: string) {
  const rows = await sql.query<{ phone: string }>(
    `update souq_pending set profile = $2::jsonb
     where phone = $1 and token_hash = $3 and expires_at > now()
     returning phone`,
    [phone, profileJson, tokenHash],
  );
  if (!rows[0]) return { ok: false as const, error: "missing" as const };
  return { ok: true as const };
}
