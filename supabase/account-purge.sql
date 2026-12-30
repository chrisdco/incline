-- Grace-period account purge, run inside Supabase (docs/decisions/ACCOUNT-DELETION.md).
-- pg_cron calls the `account-purge` edge function every night; the function wipes photos (Storage API), rows (purge_user_rows), then
-- the Clerk user. Ships dark: the function refuses unless its
-- ACCOUNT_DELETION_ENABLED secret is "true".

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- Deletes every row the user owns in any public table with a `user_id`
-- column, so a new table can never be missed. account_deletions goes last
-- (the caller removes it after Storage and Clerk succeed). Retries in passes
-- because some user tables reference others.
create or replace function public.purge_user_rows(p_user text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  pending text[];
  failed text[];
  t text;
  total integer := 0;
  n integer;
  their_handle text;
begin
  if p_user is null or length(p_user) < 5 then
    raise exception 'purge_user_rows: bad user id';
  end if;
  select h.handle into their_handle from public.handles h where h.user_id = p_user;
  select array_agg(c.table_name::text order by c.table_name)
    into pending
    from information_schema.columns c
    join information_schema.tables tb using (table_schema, table_name)
   where c.table_schema = 'public'
     and c.column_name = 'user_id'
     and tb.table_type = 'BASE TABLE'
     and c.table_name <> 'account_deletions';
  for pass in 1..6 loop
    failed := '{}';
    foreach t in array coalesce(pending, '{}') loop
      begin
        execute format('delete from public.%I where user_id = $1', t) using p_user;
        get diagnostics n = row_count;
        total := total + n;
      exception when foreign_key_violation then
        failed := failed || t;
      end;
    end loop;
    exit when cardinality(failed) = 0;
    pending := failed;
  end loop;
  if cardinality(failed) > 0 then
    raise exception 'purge_user_rows: could not clear %', failed;
  end if;
  -- Links name two people, so they have no user_id column (relationships.sql).
  if to_regclass('public.relationships') is not null then
    delete from public.relationships where p_user in (from_user, to_user);
    get diagnostics n = row_count;
    total := total + n;
  end if;
  -- The same for follows, blocks and reports (social.sql).
  if to_regclass('public.follows') is not null then
    delete from public.follows where p_user in (from_user, to_user);
    get diagnostics n = row_count;
    total := total + n;
    delete from public.blocks where p_user in (blocker, blocked);
    get diagnostics n = row_count;
    total := total + n;
    delete from public.person_reports where p_user in (reporter, reported);
    get diagnostics n = row_count;
    total := total + n;
  end if;
  -- Answers others wrote to this person stay, without their id.
  if to_regclass('public.workout_comments') is not null then
    update public.workout_comments set reply_to = null where reply_to = p_user;
  end if;
  -- What others got in their inbox about this person ("Sam wants to follow you").
  if to_regclass('public.inbox_items') is not null then
    delete from public.inbox_items where actor_id = p_user or data ->> 'handle' = their_handle;
    get diagnostics n = row_count;
    total := total + n;
  end if;
  return total;
end;
$$;
revoke all on function public.purge_user_rows(text) from public, anon, authenticated;
grant execute on function public.purge_user_rows(text) to service_role;

-- Shared secret between pg_cron and the function, generated inside the
-- database (no person ever sees it). The function checks it via this RPC.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'account_purge_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'account_purge_secret');
  end if;
end $$;

create or replace function public.account_purge_secret_ok(p_secret text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1 from vault.decrypted_secrets
     where name = 'account_purge_secret' and decrypted_secret = p_secret
  );
$$;
revoke all on function public.account_purge_secret_ok(text) from public, anon, authenticated;
grant execute on function public.account_purge_secret_ok(text) to service_role;

-- Every night (03:00 UTC), so data is gone the night the grace period ends. Nothing due costs nothing.
select cron.unschedule('account-purge') where exists (select 1 from cron.job where jobname = 'account-purge');
select cron.schedule(
  'account-purge',
  '0 3 * * *',
  $job$
  select net.http_post(
    url := 'https://hgzihfjzfwdemjaeledc.supabase.co/functions/v1/account-purge',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'account_purge_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
  $job$
);
