-- A deleted shop's name stays taken for 90 days so a new shop cannot inherit it.
create table if not exists souq_slug_tombstones (
  slug text primary key,
  released_at timestamptz not null
);
