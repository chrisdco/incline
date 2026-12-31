-- Coach links (docs/decisions/PEOPLE.md §2; rules in src/contracts/people/coach.ts).
-- One row per link between two people. The friend decides what the coach may
-- see (`scopes`), can change it and can end it; the coach can end it too.
-- Follows live apart, in social.sql: nobody may read a no or a block (docs/decisions/FRIENDS.md).
--
-- People read their own rows and never write the table: the friend answers
-- through coach_answer(), flips one scope with coach_set_scope(), and
-- either side leaves through coach_end(). An invite comes from the `people`
-- function through coach_invite(). A coach's reads of someone's training go
-- through that function too, which checks the row on every request.
-- Idempotent: safe to re-run. Run after inbox.sql; account-purge.sql clears the rows.

create table if not exists public.relationships (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'coach' check (kind in ('coach')),
  -- The coach, and the person being coached.
  from_user text not null,
  to_user text not null,
  status text not null default 'pending' check (status in ('pending', 'active', 'ended')),
  scopes text[] not null default '{}' check (scopes <@ array['view_training', 'view_friction', 'edit_plans', 'message']),
  -- The coach's name as the friend sees it: RLS keeps profiles private to their owner.
  from_name text not null check (char_length(from_name) between 1 and 60),
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  ended_at timestamptz,
  ended_by text,
  check (from_user <> to_user)
);
create unique index if not exists relationships_open_idx on public.relationships (from_user, to_user, kind) where status <> 'ended';
create index if not exists relationships_to_idx on public.relationships (to_user, created_at desc);
-- One coach per person: two would pull a plan both ways.
create unique index if not exists relationships_one_coach_idx on public.relationships (to_user) where kind = 'coach' and status = 'active';

-- The table may be older than the last two scopes.
alter table public.relationships drop constraint if exists relationships_scopes_check;
alter table public.relationships add constraint relationships_scopes_check
  check (scopes <@ array['view_training', 'view_friction', 'edit_plans', 'message']);

alter table public.relationships enable row level security;
revoke all on public.relationships from anon, authenticated;
grant select on public.relationships to authenticated;
drop policy if exists relationships_read on public.relationships;
create policy relationships_read on public.relationships for select to authenticated
  using (from_user = (select auth.jwt() ->> 'sub') or to_user = (select auth.jwt() ->> 'sub'));

-- Who the friend is to their coach, for the coach's inbox.
create or replace function public.coach_person_name(p_user text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select left(coalesce((select nullif(btrim(name), '') from profiles where user_id = p_user and deleted_at is null limit 1), 'Someone'), 60);
$$;

-- Returns 'sent', 'open' (already invited or linked) or 'wait' (they said no, or left, in the last 7 days).
create or replace function public.coach_invite(p_from text, p_to text, p_name text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_name text := left(btrim(p_name), 60);
begin
  if exists (select 1 from relationships where from_user = p_from and to_user = p_to and kind = 'coach' and status <> 'ended') then
    return 'open';
  end if;
  -- A no is a no for a while: asking again right away would be nagging.
  if exists (select 1 from relationships where from_user = p_from and to_user = p_to and kind = 'coach'
               and ended_by = p_to and ended_at > now() - interval '7 days') then
    return 'wait';
  end if;
  insert into relationships (from_user, to_user, from_name) values (p_from, p_to, v_name)
  on conflict (from_user, to_user, kind) where status <> 'ended' do nothing
  returning id into v_id;
  if v_id is null then return 'open'; end if;
  perform inbox_notify(p_to, 'coach_invite', v_name || ' wants to coach you',
    'Choose what they can do. Nothing is shared until you accept.', 'coach', jsonb_build_object('link', v_id), p_from, 'coach_invite:' || v_id);
  return 'sent';
end;
$$;

-- False when nothing changed: not theirs, already answered, or they have a coach.
create or replace function public.coach_answer(p_id uuid, p_accept boolean, p_scopes text[] default '{}')
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user text := (select auth.jwt() ->> 'sub');
  v_yes boolean := coalesce(p_accept, false);
  v_row relationships;
begin
  if v_yes and exists (select 1 from relationships where to_user = v_user and kind = 'coach' and status = 'active') then
    return false;
  end if;
  update relationships set
      status = case when v_yes then 'active' else 'ended' end,
      scopes = case when v_yes then array(select distinct unnest(coalesce(p_scopes, '{}'))) else '{}' end,
      answered_at = now(),
      ended_at = case when v_yes then null else now() end,
      ended_by = case when v_yes then null else v_user end
    where id = p_id and to_user = v_user and status = 'pending'
    returning * into v_row;
  if v_row.id is null then return false; end if;
  perform inbox_notify(v_row.from_user, 'coach_update',
    coach_person_name(v_user) || case when v_yes then ' said yes to coaching' else ' said no to coaching' end,
    case when v_yes then 'Their page shows what they chose to share.' else 'Nothing is shared. You can ask again in a week.' end,
    'admin_person', jsonb_build_object('person', v_user), v_user, null);
  return true;
exception when unique_violation then
  -- Two invites accepted at the same moment, on two phones.
  return false;
end;
$$;

-- One switch at a time, so an app that doesn't know a scope can't turn it off.
create or replace function public.coach_set_scope(p_id uuid, p_scope text, p_on boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  -- No note to the coach: what someone stops sharing is theirs to mention.
  update relationships set scopes = case when p_on then array_append(array_remove(scopes, p_scope), p_scope) else array_remove(scopes, p_scope) end
    where id = p_id and to_user = (select auth.jwt() ->> 'sub') and status = 'active' and p_scope is not null and p_on is not null;
  return found;
end;
$$;

-- For apps from before coach_set_scope (Build 4 and older): they send the whole
-- list of the two scopes they know, so the others stay as they are.
create or replace function public.coach_set_scopes(p_id uuid, p_scopes text[])
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  update relationships set scopes = array(
      select unnest(coalesce(p_scopes, '{}'))
      union
      select s from unnest(scopes) s where s not in ('view_training', 'view_friction'))
    where id = p_id and to_user = (select auth.jwt() ->> 'sub') and status = 'active';
  return found;
end;
$$;

-- Either side, at any time. Also takes back an invite that was not answered.
create or replace function public.coach_end(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user text := (select auth.jwt() ->> 'sub');
  v_row relationships;
begin
  select * into v_row from relationships where id = p_id and v_user in (from_user, to_user) and status <> 'ended' for update;
  if v_row.id is null then return false; end if;
  update relationships set status = 'ended', scopes = '{}', ended_at = now(), ended_by = v_user where id = p_id;
  if v_row.status = 'pending' then
    -- The invite is gone, so its note would lead nowhere.
    update inbox_items set deleted_at = now()
      where user_id = v_row.to_user and kind = 'coach_invite' and data ->> 'link' = p_id::text and deleted_at is null;
  elsif v_user = v_row.to_user then
    perform inbox_notify(v_row.from_user, 'coach_update', coach_person_name(v_user) || ' ended coaching', 'Their training is no longer shared with you.',
      'admin_person', jsonb_build_object('person', v_user), v_user, null);
  else
    perform inbox_notify(v_row.to_user, 'coach_update', v_row.from_name || ' stopped coaching you', 'They can no longer see your training.',
      null, null, v_row.from_user, null);
  end if;
  return true;
end;
$$;

revoke all on function public.coach_person_name(text) from public, anon, authenticated;
revoke all on function public.coach_invite(text, text, text) from public, anon, authenticated;
revoke all on function public.coach_answer(uuid, boolean, text[]) from public, anon;
revoke all on function public.coach_set_scope(uuid, text, boolean) from public, anon;
revoke all on function public.coach_set_scopes(uuid, text[]) from public, anon;
revoke all on function public.coach_end(uuid) from public, anon;
grant execute on function public.coach_invite(text, text, text) to service_role;
grant execute on function public.coach_answer(uuid, boolean, text[]) to authenticated;
grant execute on function public.coach_set_scope(uuid, text, boolean) to authenticated;
grant execute on function public.coach_set_scopes(uuid, text[]) to authenticated;
grant execute on function public.coach_end(uuid) to authenticated;
