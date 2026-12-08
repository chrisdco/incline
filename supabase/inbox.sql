-- In-app inbox (docs/decisions/INBOX.md; kinds and labels in
-- src/contracts/inbox/items.ts). Written by the server only (SQL functions
-- below, service role); a person reads their own rows and may set only
-- read_at and deleted_at. Idempotent: safe to re-run. Run before ai-usage.sql.
create table if not exists public.inbox_items (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  kind text not null check (kind ~ '^[a-z][a-z0-9_.]{1,47}$'),
  title text not null check (char_length(title) between 1 and 120),
  body text not null default '' check (char_length(body) <= 600),
  link text check (link is null or link ~ '^[a-z_]{1,32}$'),
  data jsonb,
  -- Who caused it (a requester; later a friend). Lets filters and mutes work per person.
  actor_id text,
  -- Same key, same person: written once (e.g. one 80 % notice per meter per window).
  dedupe_key text,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  deleted_at timestamptz
);
create index if not exists inbox_items_user_created_idx on public.inbox_items (user_id, created_at desc) where deleted_at is null;
create unique index if not exists inbox_items_dedupe_idx on public.inbox_items (user_id, dedupe_key) where dedupe_key is not null;

alter table public.inbox_items enable row level security;
drop policy if exists inbox_items_read on public.inbox_items;
create policy inbox_items_read on public.inbox_items for select to authenticated
  -- Deleted rows stay readable to their owner so Undo can find them; lists filter deleted_at.
  using (user_id = (select auth.jwt() ->> 'sub'));
drop policy if exists inbox_items_mark on public.inbox_items;
create policy inbox_items_mark on public.inbox_items for update to authenticated
  using (user_id = (select auth.jwt() ->> 'sub'))
  with check (user_id = (select auth.jwt() ->> 'sub'));
-- Columns, not just rows: a client can mark read or delete, never rewrite an item.
revoke all on public.inbox_items from anon, authenticated;
grant select on public.inbox_items to authenticated;
grant update (read_at, deleted_at) on public.inbox_items to authenticated;

create or replace function public.inbox_notify(
  p_user text, p_kind text, p_title text, p_body text,
  p_link text default null, p_data jsonb default null, p_actor text default null, p_dedupe text default null)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.inbox_items (user_id, kind, title, body, link, data, actor_id, dedupe_key)
  values (p_user, p_kind, left(p_title, 120), left(coalesce(p_body, ''), 600), p_link, p_data, p_actor, p_dedupe)
  on conflict (user_id, dedupe_key) where dedupe_key is not null do nothing;
$$;

-- Everyone who runs the app (active owner / staff).
create or replace function public.inbox_notify_admins(
  p_kind text, p_title text, p_body text, p_link text default null, p_data jsonb default null, p_actor text default null)
returns void
language sql
security definer
set search_path = public
as $$
  select public.inbox_notify(a.user_id, p_kind, p_title, p_body, p_link, p_data, p_actor, null)
  from public.account_access a
  where a.tier in ('owner', 'staff') and a.status = 'active';
$$;

-- Deleted items go after 30 days, everything after 180.
create or replace function public.inbox_prune()
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.inbox_items
  where created_at < now() - interval '180 days' or deleted_at < now() - interval '30 days';
$$;

revoke all on function public.inbox_notify(text, text, text, text, text, jsonb, text, text) from public, anon, authenticated;
revoke all on function public.inbox_notify_admins(text, text, text, text, jsonb, text) from public, anon, authenticated;
revoke all on function public.inbox_prune() from public, anon, authenticated;
grant execute on function public.inbox_notify(text, text, text, text, text, jsonb, text, text) to service_role;
grant execute on function public.inbox_notify_admins(text, text, text, text, jsonb, text) to service_role;
grant execute on function public.inbox_prune() to service_role;

select cron.unschedule('inbox-prune') where exists (select 1 from cron.job where jobname = 'inbox-prune');
select cron.schedule('inbox-prune', '29 3 * * *', 'select public.inbox_prune()');
