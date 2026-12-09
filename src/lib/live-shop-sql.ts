/** Same gate as the public catalogue: unhidden, not on name hold, not a demo, publishable, real WhatsApp, plan still open. */
export const LIVE_GRACE_MS = 5 * 86400000;

export const LIVE_SQL = `
  s.hidden = false
  and s.name_hold = false
  and s.demo = false
  and coalesce(a.data->>'demo', 'false') <> 'true'
  and s.publishable = true
  and a.data->>'whatsappPhone' ~ '^\\+9627[789][0-9]{7}$'
  and (
    coalesce(nullif(a.data->>'planEnds', '')::bigint, 0) = 0
    or (a.data->>'planEnds')::bigint > $1
    or (s.plan <> 'free' and (a.data->>'planEnds')::bigint + $2 > $1)
  )
`;
