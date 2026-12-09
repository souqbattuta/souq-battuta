-- One username per account. If older rows already clash, say how many and
-- leave them alone. Otherwise create the same index as 0013.
do $$
declare
  n integer;
begin
  select count(*) into n
  from (
    select lower(btrim(regexp_replace(coalesce(data->>'username', ''), '\s+', ' ', 'g'))) as key
    from souq_accounts
    where coalesce(btrim(data->>'username'), '') <> ''
    group by 1
    having count(*) > 1
  ) clashes;
  if n > 0 then
    raise notice 'duplicate usernames: %', n;
  else
    create unique index if not exists souq_accounts_username_key
      on souq_accounts (lower(btrim(regexp_replace(coalesce(data->>'username', ''), '\s+', ' ', 'g'))))
      where coalesce(btrim(data->>'username'), '') <> '';
  end if;
end $$;
