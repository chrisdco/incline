-- A coach's suggestions (docs/decisions/NEXT-FEATURES.md §4b; rules in src/contracts/people/suggestions.ts).
-- A suggestion is never written into someone's routine here: their phone compares it
-- with the routine as it is, applies what they tick, and says what became of it.
--
-- The person coached reads their own rows and answers through the functions below.
-- A coach sends and reads through the `people` function, which checks every exercise.
-- Rows go with their coach link, so account-purge.sql clears them too.
-- Idempotent: safe to re-run. Run after relationships.sql.

create table if not exists public.coach_suggestions (
  id uuid primary key default gen_random_uuid(),
  link uuid not null references public.relationships (id) on delete cascade,
  from_user text not null,
  to_user text not null,
  from_name text not null check (char_length(from_name) between 1 and 60),
  kind text not null default 'routine' check (kind in ('routine')),
  -- The synced id of the routine it is about, which may be gone by now.
  target uuid not null,
  title text not null check (char_length(title) between 1 and 60),
  reason text not null check (char_length(reason) between 1 and 280),
  body jsonb not null check (pg_column_size(body) < 60000),
  total int not null check (total between 1 and 61),
  status text not null default 'open' check (status in ('open', 'applied', 'part', 'kept', 'withdrawn', 'replaced')),
  taken int not null default 0,
  -- What the person's other phones need: the weights that count, and which they swapped back.
  answer jsonb check (pg_column_size(answer) < 20000),
  seen_at timestamptz,
  answered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists coach_suggestions_to_idx on public.coach_suggestions (to_user, updated_at desc);
create index if not exists coach_suggestions_link_idx on public.coach_suggestions (link, created_at desc);
-- Never two waiting for one routine.
create unique index if not exists coach_suggestions_open_idx on public.coach_suggestions (to_user, target) where status = 'open';

alter table public.coach_suggestions enable row level security;
revoke all on public.coach_suggestions from anon, authenticated;
grant select on public.coach_suggestions to authenticated;
drop policy if exists coach_suggestions_read on public.coach_suggestions;
create policy coach_suggestions_read on public.coach_suggestions for select to authenticated
  using (to_user = (select auth.jwt() ->> 'sub'));

-- Its note in the inbox leads nowhere once there is nothing to answer.
create or replace function public.coach_suggestion_forget(p_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update inbox_items set deleted_at = now() where kind = 'coach_suggestion' and data ->> 'suggestion' = p_id::text and deleted_at is null;
$$;

-- 'sent', 'closed' (not allowed any more) or 'limit'. For the `people` function only.
create or replace function public.coach_suggest(p_from text, p_to text, p_target uuid, p_title text, p_reason text, p_body jsonb, p_total int)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link relationships;
  v_old uuid;
  v_id uuid;
begin
  -- The lock also puts two sends at the same moment after one another.
  select * into v_link from relationships
    where from_user = p_from and to_user = p_to and kind = 'coach' and status = 'active' and 'edit_plans' = any (scopes) for update;
  if v_link.id is null then return 'closed'; end if;
  if (select count(*) from coach_suggestions where link = v_link.id and created_at > now() - interval '1 day') >= 30 then return 'limit'; end if;
  update coach_suggestions set status = 'replaced', updated_at = now()
    where to_user = p_to and target = p_target and status = 'open' returning id into v_old;
  if v_old is not null then perform coach_suggestion_forget(v_old); end if;
  insert into coach_suggestions (link, from_user, to_user, from_name, target, title, reason, body, total)
    values (v_link.id, p_from, p_to, v_link.from_name, p_target, p_title, p_reason, p_body, p_total) returning id into v_id;
  perform inbox_notify(p_to, 'coach_suggestion',
    v_link.from_name || ' suggests ' || p_total || case when p_total = 1 then ' change to ' else ' changes to ' end || p_title,
    p_reason, 'coach_suggestion', jsonb_build_object('suggestion', v_id), p_from, 'coach_suggestion:' || v_id);
  return 'sent';
end;
$$;

-- The coach takes it back. False once it was answered.
create or replace function public.coach_suggestion_withdraw(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  update coach_suggestions set status = 'withdrawn', updated_at = now()
    where id = p_id and from_user = (select auth.jwt() ->> 'sub') and status = 'open';
  if not found then return false; end if;
  perform coach_suggestion_forget(p_id);
  return true;
end;
$$;

-- What the person did with it, and the state it is in now. The phone may say so late:
-- something applied offline stays applied, even if it was taken back meanwhile.
create or replace function public.coach_suggestion_answer(p_id uuid, p_status text, p_taken int default 0, p_answer jsonb default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user text := (select auth.jwt() ->> 'sub');
  v_row coach_suggestions;
  v_next text := p_status;
begin
  select * into v_row from coach_suggestions where id = p_id and to_user = v_user for update;
  if v_row.id is null then return 'gone'; end if;
  if p_status = 'seen' then
    update coach_suggestions set seen_at = coalesce(seen_at, now()), updated_at = case when seen_at is null then now() else updated_at end where id = p_id;
    update inbox_items set read_at = now() where user_id = v_user and kind = 'coach_suggestion' and data ->> 'suggestion' = p_id::text and read_at is null;
    return v_row.status;
  end if;
  if p_status is null or p_status not in ('open', 'applied', 'part', 'kept') then return v_row.status; end if;
  if p_status = 'kept' and v_row.status in ('withdrawn', 'replaced') then return v_row.status; end if;
  -- "Keep mine" from a phone that hadn't heard it was applied on another one. The one that applied it says it undid that first.
  if p_status = 'kept' and v_row.status in ('applied', 'part') and coalesce(p_answer ->> 'undone', '') <> 'true' then return v_row.status; end if;
  -- Undo: open again, unless there is nothing left to answer.
  if p_status = 'open' and (v_row.status in ('withdrawn', 'replaced')
      or exists (select 1 from coach_suggestions where to_user = v_user and target = v_row.target and status = 'open' and id <> p_id)
      or not exists (select 1 from relationships where id = v_row.link and status = 'active' and 'edit_plans' = any (scopes))) then
    v_next := case when v_row.status in ('withdrawn', 'replaced') then v_row.status else 'kept' end;
  end if;
  update coach_suggestions set status = v_next,
      taken = case when v_next in ('applied', 'part') then least(greatest(coalesce(p_taken, 0), 0), total) else 0 end,
      answer = case when v_next in ('applied', 'part') then p_answer end,
      seen_at = coalesce(seen_at, now()),
      answered_at = case when v_next = 'open' then null else coalesce(answered_at, now()) end,
      updated_at = now()
    where id = p_id;
  if v_next <> 'open' then
    perform coach_suggestion_forget(p_id);
  else
    -- Undone: it waits again, so its note is back too.
    update inbox_items set deleted_at = null where user_id = v_user and kind = 'coach_suggestion' and data ->> 'suggestion' = p_id::text;
  end if;
  -- Told once, and only about something that changed.
  if v_next in ('applied', 'part', 'kept') and v_row.status <> v_next
      and exists (select 1 from relationships where id = v_row.link and status = 'active') then
    perform inbox_notify(v_row.from_user, 'coach_update',
      coach_person_name(v_user) || case v_next when 'kept' then ' kept their own ' else ' applied your changes to ' end || v_row.title,
      case v_next when 'part' then p_taken || ' of ' || v_row.total || ' changes' when 'applied' then 'All of them' else 'Nothing was changed.' end,
      'admin_person', jsonb_build_object('person', v_user), v_user, 'coach_suggestion_answer:' || p_id);
  end if;
  return v_next;
end;
$$;

-- Coaching ended, was blocked, or suggesting was switched off: what waits is withdrawn, what was applied stays.
create or replace function public.coach_suggestions_close()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  for v_id in update coach_suggestions set status = 'withdrawn', updated_at = now() where link = new.id and status = 'open' returning id loop
    perform coach_suggestion_forget(v_id);
  end loop;
  return null;
end;
$$;
drop trigger if exists coach_suggestions_close on public.relationships;
create trigger coach_suggestions_close after update of status, scopes on public.relationships
  for each row when (old.status = 'active' and (new.status <> 'active' or not 'edit_plans' = any (new.scopes)))
  execute function public.coach_suggestions_close();

revoke all on function public.coach_suggestion_forget(uuid) from public, anon, authenticated;
revoke all on function public.coach_suggestions_close() from public, anon, authenticated;
revoke all on function public.coach_suggest(text, text, uuid, text, text, jsonb, int) from public, anon, authenticated;
revoke all on function public.coach_suggestion_withdraw(uuid) from public, anon;
revoke all on function public.coach_suggestion_answer(uuid, text, int, jsonb) from public, anon;
grant execute on function public.coach_suggest(text, text, uuid, text, text, jsonb, int) to service_role;
grant execute on function public.coach_suggestion_withdraw(uuid) to authenticated;
grant execute on function public.coach_suggestion_answer(uuid, text, int, jsonb) to authenticated;

notify pgrst, 'reload schema';
