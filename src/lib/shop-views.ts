import { LIVE_GRACE_MS, LIVE_SQL } from "./live-shop-sql.ts";

type ViewSql = {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
};

async function currentViews(sql: ViewSql, slug: string) {
  const rows = await sql.query<{ views: number }>(`select views from souq_views where shop_slug = $1`, [slug]);
  return Number(rows[0]?.views ?? 0);
}

/**
 * Count one view of a public shop. Unknown slugs never get a row.
 * Over the hourly or daily limit, the current count is returned unchanged.
 */
export async function countPublicView(
  sql: ViewSql,
  slug: string,
  ip: string,
  allow: (bucket: string, limit: number, windowSeconds: number) => Promise<boolean>,
  now = Date.now(),
) {
  const live = await sql.query<{ slug: string }>(
    `select s.slug
     from souq_shops s
     join souq_accounts a on a.phone = s.owner_phone
     where s.slug = $3
       and ${LIVE_SQL}`,
    [now, LIVE_GRACE_MS, slug],
  );
  if (!live[0]) return currentViews(sql, slug);
  if (!(await allow(`view:${ip}:${slug}`, 1, 3600))) return currentViews(sql, slug);
  if (!(await allow(`view:day:${ip}`, 300, 86400))) return currentViews(sql, slug);
  await sql.query(
    `insert into souq_views (shop_slug, views) values ($1, 1)
     on conflict (shop_slug) do update set views = souq_views.views + 1`,
    [slug],
  );
  return currentViews(sql, slug);
}
