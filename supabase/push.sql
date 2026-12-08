-- Push for inbox items (docs/decisions/INBOX.md "Push"; shapes in
-- src/contracts/inbox/push.ts). Push is a delivery channel for inbox_items
-- rows, never a second source: a push that fails leaves the item in the inbox.
--
--   push_tokens    one row per device (Expo push token), with the kinds that
--                  device turned off. Written only through the RPCs below.
--   push_outbox    one row per new item whose person has a device; the
--                  `send-push` function drains it, retries whole-request
--                  failures with backoff, and drops rows after 5 tries or 6 h.
--   push_receipts  Expo ticket ids, read back after 15 min to forget tokens
--                  of uninstalled apps (DeviceNotRegistered).
--
-- A statement trigger on inbox_items fills the outbox and pokes `send-push`
-- through pg_net; pg_cron pokes it every 5 min for retries and receipts.
-- Idempotent: safe to re-run. Run after inbox.sql.

create extension if not exists pg_cron;
create extension if not exists pg_net;

create table if not exists public.push_tokens (
  token text primary key check (token ~ '^Expo(nent)?PushToken\[[^]\s]{8,200}\]$'),
  user_id text not null,
  platform text not null check (platform in ('android', 'ios')),
  muted_kinds text[] not null default '{}' check (cardinality(muted_kinds) <= 32),
  app_version text check (app_version is null or char_length(app_version) <= 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- The last Expo error for this device (credentials, a too-big message), for the owner to read.
  last_error text
);
create index if not exists push_tokens_user_idx on public.push_tokens (user_id);
alter table public.push_tokens enable row level security;
-- No client policies: devices register through the RPCs, the function reads with the service role.
revoke all on public.push_tokens from anon, authenticated;

create table if not exists public.push_outbox (
  item_id uuid primary key references public.inbox_items (id) on delete cascade,
  user_id text not null,
  attempts integer not null default 0,
  next_at timestamptz not null default now(),
  claimed_until timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists push_outbox_due_idx on public.push_outbox (next_at);
alter table public.push_outbox enable row level security;
revoke all on public.push_outbox from anon, authenticated;

create table if not exists public.push_receipts (
  ticket_id text primary key,
  token text not null references public.push_tokens (token) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists push_receipts_created_idx on public.push_receipts (created_at);
alter table public.push_receipts enable row level security;
revoke all on public.push_receipts from anon, authenticated;

-- A device says "send my inbox here, except these kinds". Called on every app
-- start while push is on, so a rotated token, a changed toggle made offline,
-- or a phone that switched accounts all converge. A token moves to whoever
-- registers it last (one phone, one signed-in person).
create or replace function public.push_token_register(
  p_token text, p_platform text, p_muted text[] default '{}', p_app_version text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user text := (select auth.jwt() ->> 'sub');
  v_muted text[];
begin
  if v_user is null or v_user = '' then
    raise exception 'push_token_register: not signed in' using errcode = '28000';
  end if;
  select coalesce(array_agg(k order by k), '{}') into v_muted
    from (select distinct k from unnest(coalesce(p_muted, '{}')) as k
           where k ~ '^[a-z][a-z0-9_.]{1,47}$' limit 32) s;
  insert into public.push_tokens (token, user_id, platform, muted_kinds, app_version)
  values (p_token, v_user, p_platform, v_muted, left(p_app_version, 40))
  on conflict (token) do update
    set user_id = excluded.user_id,
        platform = excluded.platform,
        muted_kinds = excluded.muted_kinds,
        app_version = excluded.app_version,
        updated_at = now(),
        last_error = null;
  -- At most 10 devices per person: the least recently seen go.
  delete from public.push_tokens
   where user_id = v_user
     and token in (select token from public.push_tokens where user_id = v_user
                    order by updated_at desc offset 10);
end;
$$;

-- Forget a device. Knowing the token is the right to forget it, so this also
-- works signed out: a sign-out made offline is retried on the next launch.
create or replace function public.push_token_forget(p_token text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.push_tokens where token = p_token;
$$;

revoke all on function public.push_token_register(text, text, text[], text) from public, anon, authenticated;
revoke all on function public.push_token_forget(text) from public, anon, authenticated;
grant execute on function public.push_token_register(text, text, text[], text) to authenticated;
grant execute on function public.push_token_forget(text) to anon, authenticated;

-- Shared secret between the database and `send-push`, generated inside the
-- database (no person ever sees it). The function checks it via this RPC.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'push_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'push_secret');
  end if;
end $$;

create or replace function public.push_secret_ok(p_secret text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1 from vault.decrypted_secrets
     where name = 'push_secret' and decrypted_secret = p_secret
  );
$$;
revoke all on function public.push_secret_ok(text) from public, anon, authenticated;
grant execute on function public.push_secret_ok(text) to service_role;

-- Ask `send-push` to drain the outbox. pg_net sends after the transaction
-- commits, so the function sees the rows that caused the poke.
create or replace function public.push_kick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform net.http_post(
    url := 'https://hgzihfjzfwdemjaeledc.supabase.co/functions/v1/send-push',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'push_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
end;
$$;
revoke all on function public.push_kick() from public, anon, authenticated;
grant execute on function public.push_kick() to service_role;

-- New items whose person has at least one device go to the outbox; one poke
-- per statement (inbox_notify_admins writes several rows at once).
create or replace function public.push_enqueue()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.push_outbox (item_id, user_id)
  select n.id, n.user_id from new_rows n
   where exists (select 1 from public.push_tokens t where t.user_id = n.user_id)
  on conflict (item_id) do nothing;
  if found then
    begin
      perform public.push_kick();
    exception when others then
      -- The outbox row stays; the 5-minute cron sends it. Never fail the inbox write.
      null;
    end;
  end if;
  return null;
end;
$$;
revoke all on function public.push_enqueue() from public, anon, authenticated;

drop trigger if exists inbox_items_push on public.inbox_items;
create trigger inbox_items_push
  after insert on public.inbox_items
  referencing new table as new_rows
  for each statement execute function public.push_enqueue();

-- Claim due outbox rows for one send. Rows for items already read or deleted
-- (seen on the web, say) and rows older than 6 h are dropped first: a late
-- push for something already handled is noise, and the inbox keeps it.
create or replace function public.push_claim(p_limit integer default 50)
returns table (item_id uuid, user_id text, kind text, title text, body text, link text, data jsonb, attempts integer)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  delete from public.push_outbox o
   using public.inbox_items i
   where i.id = o.item_id
     and (i.read_at is not null or i.deleted_at is not null);
  delete from public.push_outbox o where o.created_at < now() - interval '6 hours' or o.attempts >= 5;
  return query
  with due as (
    select o.item_id from public.push_outbox o
     where o.next_at <= now() and (o.claimed_until is null or o.claimed_until < now())
     order by o.next_at
     limit greatest(1, least(p_limit, 200))
     for update skip locked
  ), claimed as (
    update public.push_outbox o
       set claimed_until = now() + interval '2 minutes', attempts = o.attempts + 1
      from due
     where o.item_id = due.item_id
    returning o.item_id, o.user_id, o.attempts
  )
  select c.item_id, c.user_id, i.kind, i.title, i.body, i.link, i.data, c.attempts
    from claimed c join public.inbox_items i on i.id = c.item_id;
end;
$$;

-- The request to Expo failed as a whole (network, 429, 5xx): try again later,
-- 2, 4, 8, 16 min. push_claim drops a row after its fifth try.
create or replace function public.push_retry(p_items uuid[])
returns void
language sql
security definer
set search_path = public
as $$
  update public.push_outbox
     set next_at = now() + make_interval(mins => power(2, attempts)::int), claimed_until = null
   where item_id = any(p_items);
$$;

revoke all on function public.push_claim(integer) from public, anon, authenticated;
revoke all on function public.push_retry(uuid[]) from public, anon, authenticated;
grant execute on function public.push_claim(integer) to service_role;
grant execute on function public.push_retry(uuid[]) to service_role;

-- Every 5 min, only when there is something to do: retries and receipts.
create or replace function public.push_tick()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.push_outbox where next_at <= now())
     or exists (select 1 from public.push_receipts where created_at < now() - interval '15 minutes') then
    perform public.push_kick();
  end if;
end;
$$;
revoke all on function public.push_tick() from public, anon, authenticated;
grant execute on function public.push_tick() to service_role;

select cron.unschedule('push-tick') where exists (select 1 from cron.job where jobname = 'push-tick');
select cron.schedule('push-tick', '*/5 * * * *', 'select public.push_tick()');
