-- Friends: follow, requests, block, report and what a follower may read
-- (docs/decisions/FRIENDS.md; words and limits in src/contracts/social/people.ts,
-- who sees what in src/contracts/social/visibility.ts).
--
-- No client reads or writes these tables. Everything goes through the social_*
-- functions, which take the caller from the token and name other people by
-- @handle only. Someone who said no, or blocked, must not be readable off a
-- row, so this is not the `relationships` table (both sides read that one).
-- Idempotent. Run after profile.sql, relationships.sql, inbox.sql and access-profiles.sql;
-- then account-purge.sql.

create table if not exists public.social_settings (
  user_id text primary key,
  active boolean not null default true,
  -- Found by name; off = only by the exact @handle.
  findable boolean not null default true,
  -- Followers see workouts from here on, unless share_older.
  started_at timestamptz not null default now(),
  share_older boolean not null default false
);
create table if not exists public.follows (
  from_user text not null,
  to_user text not null,
  status text not null check (status in ('pending', 'active', 'declined', 'left')),
  -- The asker took back a request that had already been declined.
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  primary key (from_user, to_user),
  check (from_user <> to_user)
);
create index if not exists follows_to_idx on public.follows (to_user, status, created_at desc);
create table if not exists public.blocks (
  blocker text not null,
  blocked text not null,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
create index if not exists blocks_blocked_idx on public.blocks (blocked);
-- Newest workouts of one person, for social_logs.
create index if not exists workout_logs_user_started_idx on public.workout_logs (user_id, started_at desc, id desc)
  where ended_at is not null and deleted_at is null;
-- One row per person and workout. Goes with the workout (cascade) and with the person (account-purge.sql).
create table if not exists public.workout_likes (
  workout_id uuid not null references public.workout_logs (id) on delete cascade,
  user_id text not null,
  created_at timestamptz not null default now(),
  primary key (workout_id, user_id)
);
create index if not exists workout_likes_user_idx on public.workout_likes (user_id, created_at desc);
-- Comments (social-comments.sql). `thread_id` is the first comment of a thread and has no foreign key on
-- purpose: that one can be deleted while the answers stay. `thread_at` keeps the thread in its place.
create table if not exists public.workout_comments (
  id uuid primary key,
  workout_id uuid not null references public.workout_logs (id) on delete cascade,
  user_id text not null,
  body text not null check (char_length(body) between 1 and 500),
  thread_id uuid,
  thread_at timestamptz,
  reply_to text,
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists workout_comments_workout_idx on public.workout_comments (workout_id, created_at desc, id desc);
create index if not exists workout_comments_user_idx on public.workout_comments (user_id, created_at desc);
create table if not exists public.comment_likes (
  comment_id uuid not null references public.workout_comments (id) on delete cascade,
  user_id text not null,
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);
create index if not exists comment_likes_user_idx on public.comment_likes (user_id, created_at desc);
-- Workouts whose owner turned comments off; a setting for all is in social_settings.
-- The file in use as someone's photo or banner; the files and who loads them are in social-media.sql.
create table if not exists public.profile_media (
  user_id text not null,
  kind text not null check (kind in ('avatar', 'banner')),
  -- Null: removed or taken down. Remembered, so a phone with an older copy doesn't put it back.
  name uuid unique,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind)
);
-- Every id a phone ever got in. A comment deleted here never comes back from a phone that missed the answer, and
-- deleting doesn't make room for more.
create table if not exists public.comment_ids (
  id uuid primary key,
  user_id text not null,
  created_at timestamptz not null default now()
);
create index if not exists comment_ids_user_idx on public.comment_ids (user_id, created_at desc);
create table if not exists public.workout_comments_off (
  workout_id uuid primary key references public.workout_logs (id) on delete cascade,
  user_id text not null
);
create table if not exists public.person_reports (
  id uuid primary key default gen_random_uuid(),
  reporter text not null,
  reported text not null,
  reason text not null check (reason in ('harassment', 'inappropriate', 'impersonation', 'spam', 'other')),
  note text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create index if not exists person_reports_open_idx on public.person_reports (created_at desc) where closed_at is null;

alter table public.person_reports add column if not exists comment_id uuid;
alter table public.person_reports add column if not exists quote text;
create index if not exists person_reports_reporter_idx on public.person_reports (reporter, created_at desc);
alter table public.social_settings add column if not exists comments boolean not null default true;

-- Also in sync-schema.sql: who sees one workout. Null = what Privacy says.
alter table public.workout_logs add column if not exists audience text;
-- The workout a routine was saved from. An id only: whose it was is looked up each time, so the name goes when they do.
alter table public.user_templates add column if not exists source_workout_id uuid;

alter table public.social_settings enable row level security;
alter table public.follows enable row level security;
alter table public.blocks enable row level security;
alter table public.person_reports enable row level security;
alter table public.workout_likes enable row level security;
alter table public.workout_comments enable row level security;
alter table public.comment_likes enable row level security;
alter table public.workout_comments_off enable row level security;
alter table public.comment_ids enable row level security;
alter table public.profile_media enable row level security;
revoke all on public.social_settings, public.follows, public.blocks, public.person_reports, public.workout_likes,
  public.workout_comments, public.comment_likes, public.workout_comments_off, public.comment_ids, public.profile_media from anon, authenticated;

-- ---------- rules ----------

-- Mirrors canSee() in visibility.ts; supabase/tests/social-access.sql holds that file's whole truth table.
create or replace function public.social_can_see(p_viewer text, p_account text, p_section text, p_item text default null)
returns boolean
language sql
immutable
set search_path = public
as $$
  select case
    when p_viewer = 'self' then true
    when p_viewer is null or p_viewer not in ('follower', 'signed_in') then false
    else case coalesce(p_item, p_section)
      when 'everyone' then p_viewer = 'follower' or p_account = 'public'
      when 'followers' then p_viewer = 'follower'
      else false
    end
  end;
$$;

-- The stored setting for a section, else its default (DEFAULT_VISIBILITY).
create or replace function public.social_audience(p_visibility jsonb, p_section text)
returns text
language sql
immutable
set search_path = public
as $$
  select case when p_visibility ->> p_section in ('everyone', 'followers', 'only_me') then p_visibility ->> p_section
    when p_section in ('goal', 'workouts', 'stats', 'records', 'routines', 'connections') then 'followers'
    else 'only_me' end;
$$;

-- May this account use Friends? Every tier may (TIER_DEFAULTS), minus what was switched off.
create or replace function public.social_allowed(p_user text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (
      select 1 from account_access a left join access_profiles p on p.id = a.profile_id
      where a.user_id = p_user and (a.status = 'suspended'
        or 'social.follow' = any(coalesce(a.features_off, '{}'))
        or ('social.follow' = any(coalesce(p.features_off, '{}')) and not 'social.follow' = any(coalesce(a.features_on, '{}')))))
    and not exists (
      select 1 from ai_flags f where f.disabled
        and (f.key = 'feature:social.follow' or (right(f.key, 1) = '*' and starts_with('feature:social.follow', left(f.key, -1)))));
$$;

-- Switched on, with a handle, and not on the way out.
create or replace function public.social_on(p_user text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from social_settings s join profiles p on p.user_id = s.user_id
      where s.user_id = p_user and s.active and p.handle is not null and p.deleted_at is null)
    and not exists (select 1 from account_deletions d where d.user_id = p_user)
    and social_allowed(p_user);
$$;

create or replace function public.social_blocked(p_a text, p_b text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from blocks where (blocker = p_a and blocked = p_b) or (blocker = p_b and blocked = p_a));
$$;

-- What a viewer who is on is to someone. A list checks the viewer once, not per person.
create or replace function public.social_viewer_of(p_viewer text, p_owner text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when not social_on(p_owner) then null
    when p_viewer = p_owner then 'self'
    when social_blocked(p_viewer, p_owner) then null
    when exists (select 1 from follows where from_user = p_viewer and to_user = p_owner and status = 'active') then 'follower'
    else 'signed_in' end;
$$;

-- self, follower, signed_in, or null: they don't exist for each other.
create or replace function public.social_viewer(p_viewer text, p_owner text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case when p_viewer is not null and social_on(p_viewer) then social_viewer_of(p_viewer, p_owner) end;
$$;

-- An old handle still leads to its owner while it is held.
create or replace function public.social_user(p_handle text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select user_id from handles
  where handle = lower(btrim(regexp_replace(coalesce(p_handle, ''), '^@+', '')))
    and (released_at is null or held_until > now());
$$;

-- What `p_from` sees of their own follow. A no within 7 days still reads as asked.
create or replace function public.social_state(p_from text, p_to text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select case
      when status = 'active' then 'following'
      when status = 'pending' then 'requested'
      when status = 'declined' and not hidden and answered_at > now() - interval '7 days' then 'requested'
      else 'none' end
    from follows where from_user = p_from and to_user = p_to), 'none');
$$;

create or replace function public.social_photo(p_user text, p_kind text default 'avatar')
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select name from profile_media where user_id = p_user and kind = p_kind;
$$;

create or replace function public.social_card(p_me text, p_user text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('handle', p.handle, 'name', left(p.name, 40), 'account', p.account_visibility,
    'photo', case when social_viewer_of(p_me, p_user) is not null then social_photo(p_user) end,
    'mine', social_state(p_me, p_user),
    -- Only a request I can still answer; my own no is over for me.
    'theirs', coalesce((select case status when 'active' then 'following' when 'pending' then 'requested' end
      from follows where from_user = p_user and to_user = p_me), 'none'),
    'blocked', exists (select 1 from blocks where blocker = p_me and blocked = p_user))
  from profiles p where p.user_id = p_user;
$$;

-- ---------- me ----------

create or replace function public.social_me()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with me as (select auth.jwt() ->> 'sub' as id)
  select jsonb_build_object(
    'on', social_on(me.id),
    'handle', (select handle from profiles where user_id = me.id),
    'findable', coalesce((select findable from social_settings where user_id = me.id), true),
    'share_older', coalesce((select share_older from social_settings where user_id = me.id), false),
    'comments', coalesce((select comments from social_settings where user_id = me.id), true),
    'since', (select started_at from social_settings where user_id = me.id),
    'requests', (select count(*) from follows f where f.to_user = me.id and f.status = 'pending' and social_on(f.from_user)),
    'followers', (select count(*) from follows f where f.to_user = me.id and f.status = 'active' and social_on(f.from_user)),
    'following', (select count(*) from follows f where f.from_user = me.id and f.status = 'active' and social_on(f.to_user)))
  from me where me.id is not null;
$$;

-- Null leaves a setting as it is. Switching off hides me at once and keeps my follows for later.
create or replace function public.social_set(p_on boolean default null, p_findable boolean default null, p_share_older boolean default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me text := auth.jwt() ->> 'sub';
begin
  if v_me is null or not social_allowed(v_me) then return null; end if;
  if p_on and not exists (select 1 from profiles where user_id = v_me and handle is not null) then return social_me(); end if;
  insert into social_settings (user_id, active, findable, share_older)
    values (v_me, coalesce(p_on, false), coalesce(p_findable, true), coalesce(p_share_older, false))
  on conflict (user_id) do update set
    active = coalesce(p_on, social_settings.active),
    findable = coalesce(p_findable, social_settings.findable),
    share_older = coalesce(p_share_older, social_settings.share_older);
  return social_me();
end;
$$;

-- ---------- finding and reading ----------

create or replace function public.social_search(p_q text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_me text := auth.jwt() ->> 'sub';
  v_q text := lower(btrim(regexp_replace(coalesce(p_q, ''), '^[\s@]+', '')));
  v_like text;
begin
  if v_me is null or not social_on(v_me) or char_length(v_q) not between 2 and 40 then return '[]'; end if;
  v_like := regexp_replace(v_q, '([\\%_])', '\\\1', 'g') || '%';
  return coalesce((
    select jsonb_agg(social_card(v_me, m.user_id) order by m.rank, lower(m.name), m.handle)
    from (
      select p.user_id, p.name, p.handle,
        case when p.handle = v_q then 0
          when exists (select 1 from follows f where f.status = 'active' and v_me in (f.from_user, f.to_user) and p.user_id in (f.from_user, f.to_user)) then 1
          else 2 end as rank
      from profiles p join social_settings s on s.user_id = p.user_id
      where p.user_id <> v_me
        and (p.handle = v_q or (s.findable and (p.handle like v_like or lower(p.name) like v_like or lower(p.name) like '% ' || v_like)))
        and social_on(p.user_id) and not social_blocked(v_me, p.user_id)
      order by 4, lower(p.name), p.handle
      limit 20) m), '[]');
end;
$$;

create or replace function public.social_person(p_handle text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_me text := auth.jwt() ->> 'sub';
  v_id text := social_user(p_handle);
  v_as text := social_viewer(v_me, v_id);
  v_p profiles;
  v_counts boolean;
begin
  if v_id is null or v_me is null then return null; end if;
  if v_as is null then
    -- My own block stays visible to me, or I could never undo it.
    if exists (select 1 from blocks where blocker = v_me and blocked = v_id) then return social_card(v_me, v_id); end if;
    return null;
  end if;
  select * into v_p from profiles where user_id = v_id;
  v_counts := social_can_see(v_as, v_p.account_visibility, social_audience(v_p.visibility, 'connections'));
  return social_card(v_me, v_id) || jsonb_build_object(
    'bio', v_p.bio,
    'banner', social_photo(v_id, 'banner'),
    'goal', case when social_can_see(v_as, v_p.account_visibility, social_audience(v_p.visibility, 'goal')) then v_p.goal end,
    -- A number when workouts are shared, or when single ones are.
    'workouts', (select case when count(*) > 0 or social_can_see(v_as, v_p.account_visibility, social_audience(v_p.visibility, 'workouts')) then count(*) end
      from social_logs(v_me, v_id)),
    'followers', case when v_counts then (select count(*) from follows where to_user = v_id and status = 'active' and social_on(from_user)) end,
    'following', case when v_counts then (select count(*) from follows where from_user = v_id and status = 'active' and social_on(to_user)) end);
end;
$$;

-- Every workout p_me may read, newest first: one person's (p_one), a single one (p_id), or everyone I follow.
-- The one place that decides it; the functions below only choose what to show of them.
-- A phone with its clock ahead counts as now, or it would sit on top for days.
-- Takes the newest p_limit of each person by index and merges those: a page never reads whole histories.
create or replace function public.social_logs(p_me text, p_one text default null, p_id uuid default null,
  p_before timestamptz default null, p_before_id uuid default null, p_limit integer default null)
returns table (id uuid, user_id text, handle text, person text, name text, at timestamptz, duration_seconds integer, volume double precision)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_people text[];
begin
  if p_me is null or not social_on(p_me) then return; end if;
  if p_id is not null then
    v_people := array(select w.user_id from workout_logs w where w.id = p_id);
  elsif p_one is not null then
    v_people := array[p_one];
  else
    v_people := array(select f.to_user from follows f where f.from_user = p_me and f.status = 'active');
  end if;
  return query
  with people as materialized (
    select p.user_id, p.handle, p.name, p.account_visibility, s.started_at, s.share_older,
      social_viewer_of(p_me, p.user_id) as viewer, social_audience(p.visibility, 'workouts') as section
    from profiles p join social_settings s on s.user_id = p.user_id
    where p.user_id = any(v_people)
  )
  select w.id, w.user_id, o.handle, o.name, w.name, least(w.started_at, now()), w.duration_seconds, w.total_volume
  from people o cross join lateral (
    select l.* from workout_logs l
    where l.user_id = o.user_id and l.ended_at is not null and l.deleted_at is null
      and (p_id is null or l.id = p_id)
      -- One of my own, asked for by itself, is always there for me: its comments are mine to read and delete.
      and (o.share_older or l.started_at >= o.started_at or (p_id is not null and o.user_id = p_me))
      and (l.started_at, l.id) < (coalesce(p_before, 'infinity'), coalesce(p_before_id, '00000000-0000-0000-0000-000000000000'))
      and social_can_see(o.viewer, o.account_visibility, o.section, l.audience)
    order by l.started_at desc, l.id desc limit p_limit) w
  where o.viewer is not null
  order by 6 desc, 1 desc limit p_limit;
end;
$$;

create or replace function public.social_comments_open(p_workout uuid, p_owner text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select comments from social_settings where user_id = p_owner), true)
    and not exists (select 1 from workout_comments_off where workout_id = p_workout);
$$;

-- The number on a card is the number I will find: without people who are not there for me, and without what I
-- reported. Each writer is checked once, however much they wrote.
create or replace function public.social_comment_counts(p_me text, p_ids uuid[])
returns table (workout_id uuid, n bigint)
language sql
stable
security definer
set search_path = public
as $$
  with c as materialized (
    select c.workout_id, c.user_id, count(*) as n from workout_comments c
    where c.workout_id = any(p_ids) and not exists (select 1 from person_reports r where r.reporter = p_me and r.comment_id = c.id)
    group by 1, 2
  ), who as materialized (
    select x.user_id from (select distinct user_id from c) x where x.user_id = p_me or social_viewer_of(p_me, x.user_id) is not null
  )
  select c.workout_id, sum(c.n)::bigint from c join who using (user_id) join workout_logs w on w.id = c.workout_id
  where social_comments_open(w.id, w.user_id) group by 1;
$$;

-- Field by field: never notes, photos, gym or effort. p_sets adds every set, for the page of one workout.
create or replace function public.social_workout_rows(p_me text, p_one text, p_id uuid, p_before timestamptz, p_before_id uuid, p_limit integer, p_sets boolean)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with logs as materialized (
    select * from social_logs(p_me, p_one, p_id, p_before, p_before_id, least(greatest(coalesce(p_limit, 20), 1), 50))
  ), said as materialized (
    select * from social_comment_counts(p_me, array(select id from logs))
  ), lifts as (
    select e.workout_log_id, e.ref_type, e.catalog_external_id, e.user_exercise_id, coalesce(c.name, u.name, 'Exercise') as name, min(e.set_index) as first, min(e.created_at) as at,
      count(*) as sets, (array_agg(e.weight order by e.weight desc nulls last, e.reps desc))[1] as weight,
      (array_agg(e.reps order by e.weight desc nulls last, e.reps desc))[1] as reps,
      case when p_sets then jsonb_agg(jsonb_build_object('kind', coalesce(e.set_type, 'working'), 'weight', e.weight, 'reps', e.reps) order by e.set_index, e.created_at) end as list
    from set_entries e
      join logs l on l.id = e.workout_log_id and l.user_id = e.user_id
      left join exercises c on e.ref_type = 'catalog' and c.external_id = e.catalog_external_id
      left join user_exercises u on e.ref_type = 'custom' and u.id = e.user_exercise_id and u.user_id = e.user_id
    where e.completed and e.deleted_at is null and coalesce(e.set_type, 'normal') <> 'warmup'
    group by e.workout_log_id, e.ref_type, e.catalog_external_id, e.user_exercise_id, coalesce(c.name, u.name, 'Exercise')
  ), plans as (
    -- What saving it as a routine needs, only for the page of one workout. Their own exercise travels as what it is, never its notes.
    select e.workout_log_id, e.ref_type, e.catalog_external_id, e.user_exercise_id, jsonb_build_object(
      'ref', e.catalog_external_id, 'warmups', count(*) filter (where e.set_type = 'warmup'), 'rest', max(e.rest_seconds), 'superset', max(e.superset_group),
      'muscle', max(coalesce(c.target_muscle, u.primary_muscle)), 'equipment', max(coalesce(c.equipment, u.equipment)),
      'pattern', max(coalesce(c.movement_pattern, u.movement_pattern)), 'category', max(coalesce(c.category, u.category)),
      'compound', coalesce(bool_or(coalesce(c.is_compound, u.is_compound)), false)) as plan
    from set_entries e
      join logs l on l.id = e.workout_log_id and l.user_id = e.user_id
      left join exercises c on e.ref_type = 'catalog' and c.external_id = e.catalog_external_id
      left join user_exercises u on e.ref_type = 'custom' and u.id = e.user_exercise_id and u.user_id = e.user_id
    where p_sets and e.completed and e.deleted_at is null
    group by 1, 2, 3, 4
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'handle', l.handle, 'person', left(l.person, 40), 'photo', social_photo(l.user_id), 'name', l.name, 'started_at', l.at,
      'minutes', round(coalesce(l.duration_seconds, 0) / 60.0), 'volume', coalesce(l.volume, 0),
      'likes', (select count(*) from workout_likes k where k.workout_id = l.id),
      'liked', exists (select 1 from workout_likes k where k.workout_id = l.id and k.user_id = p_me),
      -- Null: comments are off.
      'comments', case when social_comments_open(l.id, l.user_id) then coalesce((select n from said where workout_id = l.id), 0) end,
      'exercises', coalesce((select jsonb_agg(jsonb_build_object('name', x.name, 'sets', x.sets, 'weight', x.weight, 'reps', x.reps)
          || case when p_sets then jsonb_build_object('list', x.list, 'plan', (select y.plan from plans y where y.workout_log_id = l.id and y.ref_type = x.ref_type
            and y.catalog_external_id is not distinct from x.catalog_external_id and y.user_exercise_id is not distinct from x.user_exercise_id)) else '{}' end order by x.at, x.first, x.name)
        from lifts x where x.workout_log_id = l.id), '[]'))
      -- A copy of a copy belongs to its first maker, if I may see that one too. Otherwise nothing says there was one.
      || case when p_sets then jsonb_build_object('origin', coalesce((select t.source_workout_id from workout_logs w join user_templates t on t.id = w.template_id and t.user_id = w.user_id
        where w.id = l.id and exists (select 1 from social_logs(p_me, null, t.source_workout_id, null, null, 1))), l.id)) else '{}' end order by l.at desc, l.id desc), '[]')
  from logs l;
$$;

-- One person's workouts, or everyone I follow (p_handle null). Build 4 calls this one: keep its arguments.
create or replace function public.social_workouts(p_handle text default null, p_before timestamptz default null, p_limit integer default 20)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_me text := auth.jwt() ->> 'sub';
  v_one text := social_user(p_handle);
begin
  if v_me is null or (p_handle is not null and v_one is null) then return '[]'; end if;
  return social_workout_rows(v_me, v_one, null, p_before, null, p_limit, false);
end;
$$;

-- The same, paged by time and id: two workouts that started at the same moment are both shown.
create or replace function public.social_feed(p_handle text default null, p_before timestamptz default null, p_before_id uuid default null, p_limit integer default 20)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_me text := auth.jwt() ->> 'sub';
  v_one text := social_user(p_handle);
begin
  if v_me is null or (p_handle is not null and v_one is null) then return '[]'; end if;
  return social_workout_rows(v_me, v_one, null, p_before, p_before_id, p_limit, false);
end;
$$;

-- One workout with every set. Null: gone, or not for me; the two are never told apart.
create or replace function public.social_workout(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_me text := auth.jwt() ->> 'sub';
begin
  if v_me is null or p_id is null then return null; end if;
  return social_workout_rows(v_me, null, p_id, null, null, 1, true) -> 0;
end;
$$;

-- Who made the workouts my routines were saved from: only the ones I may see at this moment, like any other workout.
create or replace function public.social_credits(p_ids uuid[])
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_me text := auth.jwt() ->> 'sub';
begin
  if v_me is null then return '[]'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'handle', l.handle, 'name', left(l.person, 40)))
    from (select distinct x from unnest(p_ids[1:200]) x) i cross join lateral social_logs(v_me, null, i.x, null, null, 1) l
    where l.user_id <> v_me), '[]');
end;
$$;

create or replace function public.social_list(p_kind text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_me text := auth.jwt() ->> 'sub';
begin
  if v_me is null or not social_on(v_me) then return '[]'; end if;
  return coalesce((select jsonb_agg(social_card(v_me, x.id) order by x.at desc) from (
    select from_user as id, coalesce(answered_at, created_at) as at from follows
      where to_user = v_me and ((p_kind = 'requests' and status = 'pending') or (p_kind = 'followers' and status = 'active')) and social_on(from_user)
    union all
    select to_user, coalesce(answered_at, created_at) from follows
      where p_kind = 'following' and from_user = v_me and status = 'active' and social_on(to_user)
    union all
    select b.blocked, b.created_at from blocks b join profiles p on p.user_id = b.blocked
      where p_kind = 'blocked' and b.blocker = v_me and p.handle is not null
    order by at desc limit 500) x), '[]');
end;
$$;

-- ---------- changing ----------

-- Follow and block between the same two people never cross.
create or replace function public.social_lock(p_a text, p_b text)
returns void
language sql
set search_path = public
as $$
  select pg_advisory_xact_lock(hashtext('social:' || least(p_a, p_b) || ':' || greatest(p_a, p_b)));
$$;

create or replace function public.social_follow(p_handle text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me text := auth.jwt() ->> 'sub';
  v_id text := social_user(p_handle);
  v_row follows;
  v_public boolean;
  v_name text;
  v_handle text;
begin
  if v_me is null or not social_on(v_me) then return 'off'; end if;
  if v_id is null or v_id = v_me then return 'gone'; end if;
  perform social_lock(v_me, v_id);
  if social_viewer(v_me, v_id) is null then return 'gone'; end if;
  select * into v_row from follows where from_user = v_me and to_user = v_id;
  if v_row.status = 'active' then return 'following'; end if;
  select account_visibility = 'public' into v_public from profiles where user_id = v_id;
  if v_row.status = 'pending' and not v_public then return 'requested'; end if;
  -- A no is a no for a week: nobody is asked again, and the asker isn't told.
  if v_row.status = 'declined' and not v_public and v_row.answered_at > now() - interval '7 days' then
    update follows set hidden = false where from_user = v_me and to_user = v_id;
    return 'requested';
  end if;
  if (select count(*) from follows where from_user = v_me and created_at > now() - interval '24 hours') >= 50 then return 'limit'; end if;

  insert into follows (from_user, to_user, status, answered_at)
    values (v_me, v_id, case when v_public then 'active' else 'pending' end, case when v_public then now() end)
  on conflict (from_user, to_user) do update set status = excluded.status, answered_at = excluded.answered_at, hidden = false, created_at = now();
  select left(coalesce(nullif(btrim(name), ''), '@' || handle), 40), handle into v_name, v_handle from profiles where user_id = v_me;
  -- Once a day per person, so asking and taking back again isn't a way to nag.
  if v_row.from_user is null or v_row.created_at < now() - interval '24 hours' then
    if v_public then
      perform inbox_notify(v_id, 'follow_new', v_name || ' follows you now', '@' || v_handle, 'person', jsonb_build_object('handle', v_handle), v_me, null);
    else
      perform inbox_notify(v_id, 'follow_request', v_name || ' wants to follow you', 'They see nothing until you accept.', 'follow_requests', jsonb_build_object('handle', v_handle), v_me, null);
    end if;
  end if;
  return case when v_public then 'following' else 'requested' end;
end;
$$;

-- Unfollow, or take back a request. Nobody is told.
create or replace function public.social_unfollow(p_handle text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me text := auth.jwt() ->> 'sub';
  v_id text := social_user(p_handle);
begin
  if v_me is null or v_id is null then return false; end if;
  perform social_lock(v_me, v_id);
  update follows set
      hidden = status = 'declined',
      status = case when status = 'declined' then 'declined' else 'left' end
    where from_user = v_me and to_user = v_id and status <> 'left';
  if not found then return false; end if;
  update inbox_items set deleted_at = now() where user_id = v_id and actor_id = v_me and kind = 'follow_request' and deleted_at is null;
  return true;
end;
$$;

create or replace function public.social_answer(p_handle text, p_accept boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me text := auth.jwt() ->> 'sub';
  v_id text := social_user(p_handle);
  v_name text;
  v_handle text;
begin
  if v_me is null or v_id is null or not social_on(v_me) then return false; end if;
  perform social_lock(v_me, v_id);
  update follows set status = case when p_accept then 'active' else 'declined' end, answered_at = now(), hidden = false
    where from_user = v_id and to_user = v_me and status = 'pending';
  if not found then return false; end if;
  update inbox_items set read_at = coalesce(read_at, now()), deleted_at = now()
    where user_id = v_me and actor_id = v_id and kind = 'follow_request' and deleted_at is null;
  if p_accept then
    select left(coalesce(nullif(btrim(name), ''), '@' || handle), 40), handle into v_name, v_handle from profiles where user_id = v_me;
    perform inbox_notify(v_id, 'follow_accepted', v_name || ' said yes', 'You can see what they share now.', 'person', jsonb_build_object('handle', v_handle), v_me, null);
  end if;
  return true;
end;
$$;

-- Take someone out of my followers. They aren't told.
create or replace function public.social_remove_follower(p_handle text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me text := auth.jwt() ->> 'sub';
  v_id text := social_user(p_handle);
begin
  if v_me is null or v_id is null then return false; end if;
  perform social_lock(v_me, v_id);
  update follows set status = 'left', answered_at = now() where from_user = v_id and to_user = v_me and status = 'active';
  return found;
end;
$$;

-- Ends everything between two people, both ways, coaching too (PEOPLE.md). Unblocking restores nothing.
create or replace function public.social_block(p_handle text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me text := auth.jwt() ->> 'sub';
  v_id text := social_user(p_handle);
begin
  if v_me is null or v_id is null or v_id = v_me then return false; end if;
  perform social_lock(v_me, v_id);
  insert into blocks (blocker, blocked) values (v_me, v_id) on conflict do nothing;
  delete from follows where (from_user = v_me and to_user = v_id) or (from_user = v_id and to_user = v_me);
  delete from workout_likes k using workout_logs w where w.id = k.workout_id
    and ((k.user_id = v_me and w.user_id = v_id) or (k.user_id = v_id and w.user_id = v_me));
  delete from workout_comments c using workout_logs w where w.id = c.workout_id
    and ((c.user_id = v_me and w.user_id = v_id) or (c.user_id = v_id and w.user_id = v_me));
  update relationships set status = 'ended', scopes = '{}', ended_at = now(), ended_by = v_me
    where status <> 'ended' and ((from_user = v_me and to_user = v_id) or (from_user = v_id and to_user = v_me));
  update inbox_items set deleted_at = now() where deleted_at is null
    and (kind like 'follow\_%' or kind like 'coach\_%' or kind in ('workout_comment', 'comment_reply')) and ((user_id = v_me and actor_id = v_id) or (user_id = v_id and actor_id = v_me));
  return true;
end;
$$;

create or replace function public.social_unblock(p_handle text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from blocks where blocker = auth.jwt() ->> 'sub' and blocked = social_user(p_handle);
  return found;
end;
$$;

create or replace function public.social_report(p_handle text, p_reason text, p_note text default '')
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me text := auth.jwt() ->> 'sub';
  v_id text := social_user(p_handle);
begin
  if v_me is null or v_id is null or v_id = v_me then return false; end if;
  -- Only someone I can see, or just blocked.
  if social_viewer(v_me, v_id) is null and not exists (select 1 from blocks where blocker = v_me and blocked = v_id) then return false; end if;
  -- Telling us twice in a day is one report.
  if exists (select 1 from person_reports where reporter = v_me and reported = v_id and comment_id is null and created_at > now() - interval '24 hours') then return true; end if;
  if (select count(*) from person_reports where reporter = v_me and created_at > now() - interval '24 hours') >= 20 then return false; end if;
  insert into person_reports (reporter, reported, reason, note) values (v_me, v_id, p_reason, left(btrim(coalesce(p_note, '')), 500));
  perform inbox_notify_admins('person_report', 'Someone reported @' || (select handle from profiles where user_id = v_id), 'Reason: ' || p_reason,
    'admin_person', jsonb_build_object('person', v_id), v_me);
  return true;
end;
$$;

-- ---------- likes ----------

-- One inbox note per workout, always telling how it is now: "Maya and 2 others liked Push day".
-- Unread again at most once an hour, so liking and taking back is no way to nag.
create or replace function public.social_like_note()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid := case when tg_op = 'DELETE' then old.workout_id else new.workout_id end;
  v_key text := 'like:' || v_id;
  v_owner text;
  v_name text;
  v_count integer;
  v_who text;
  v_title text;
begin
  -- Two people liking at once must not each count without the other.
  perform pg_advisory_xact_lock(hashtext(v_key));
  select user_id, name into v_owner, v_name from workout_logs where id = v_id;
  -- The workout itself is going, and only an account being wiped does that: its inbox goes too.
  if v_owner is null then return null; end if;
  select count(*) into v_count from workout_likes where workout_id = v_id;
  if v_count = 0 then
    update inbox_items set deleted_at = now(), data = data || '{"none": true}' where user_id = v_owner and dedupe_key = v_key and deleted_at is null;
    return null;
  end if;
  -- The newest one the owner can still see; someone who left Friends counts, without a name.
  select left(coalesce(nullif(btrim(p.name), ''), '@' || p.handle), 40) into v_who
    from (select k.user_id, k.created_at from workout_likes k where k.workout_id = v_id order by k.created_at desc, k.user_id limit 20) k
    join profiles p on p.user_id = k.user_id where social_viewer(v_owner, k.user_id) is not null order by k.created_at desc, k.user_id limit 1;
  v_who := coalesce(v_who, 'Someone');
  v_title := v_who || case when v_count = 1 then '' when v_count = 2 then ' and 1 other' else ' and ' || (v_count - 1) || ' others' end
    || ' liked ' || left(coalesce(nullif(btrim(v_name), ''), 'your workout'), 50);
  insert into inbox_items as i (user_id, kind, title, body, link, data, dedupe_key)
    values (v_owner, 'workout_like', v_title, '', 'workout', jsonb_build_object('workout', v_id), v_key)
  on conflict (user_id, dedupe_key) where dedupe_key is not null do update set
    title = excluded.title, data = excluded.data,
    read_at = case when tg_op = 'INSERT' and i.created_at < now() - interval '1 hour' then null else i.read_at end,
    -- Put away by its owner: back only for a new like, an hour on. Gone because nobody liked it any more: back at once.
    deleted_at = case when i.data ? 'none' or (tg_op = 'INSERT' and i.created_at < now() - interval '1 hour') then null else i.deleted_at end,
    created_at = case when tg_op = 'INSERT' and i.created_at < now() - interval '1 hour' then now() else i.created_at end;
  return null;
end;
$$;
drop trigger if exists social_like_note on public.workout_likes;
create trigger social_like_note after insert or delete on public.workout_likes
  for each row execute function public.social_like_note();

-- The state wanted, not a toggle: sent twice, or late, it still ends right.
-- ok, limit, or gone (deleted, hidden or blocked; the phone drops it quietly).
create or replace function public.social_like(p_id uuid, p_on boolean)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me text := auth.jwt() ->> 'sub';
  v_owner text;
begin
  if v_me is null or p_id is null or p_on is null then return 'gone'; end if;
  if not p_on then
    delete from workout_likes where workout_id = p_id and user_id = v_me;
    return 'ok';
  end if;
  -- The same lock as a block, so nothing slips in behind one.
  select user_id into v_owner from workout_logs where id = p_id;
  if v_owner is null then return 'gone'; end if;
  perform social_lock(v_me, v_owner);
  -- Nobody likes their own.
  if not exists (select 1 from social_logs(v_me, null, p_id) l where l.user_id <> v_me) then return 'gone'; end if;
  if (select count(*) from workout_likes where user_id = v_me and created_at > now() - interval '24 hours') >= 500 then return 'limit'; end if;
  insert into workout_likes (workout_id, user_id) values (p_id, v_me) on conflict do nothing;
  return 'ok';
end;
$$;

-- Likes and comments on my own workouts, for the cards the phone draws from its own data. Only those that have any.
drop function if exists public.social_my_likes(uuid[]);
create or replace function public.social_my_counts(p_ids uuid[])
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with mine as materialized (
    select w.id, w.user_id from workout_logs w where w.id = any(p_ids[1:100]) and w.user_id = auth.jwt() ->> 'sub'
  ), said as materialized (
    select * from social_comment_counts(auth.jwt() ->> 'sub', array(select id from mine))
  ), x as (
    select m.id, (select count(*) from workout_likes k where k.workout_id = m.id) as likes,
      coalesce((select n from said where workout_id = m.id), 0) as comments from mine m
  )
  select coalesce(jsonb_object_agg(id, jsonb_build_object('likes', likes, 'comments', comments)), '{}') from x where likes + comments > 0;
$$;

-- Who liked mine, newest first. Names are only for whoever trained; everyone else has the number.
create or replace function public.social_likers(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(social_card(x.me, x.user_id) order by x.created_at desc), '[]') from (
    select k.user_id, k.created_at, w.user_id as me
    from workout_likes k join workout_logs w on w.id = k.workout_id
    where k.workout_id = p_id and w.user_id = auth.jwt() ->> 'sub' and social_viewer(w.user_id, k.user_id) is not null
    order by k.created_at desc limit 200) x;
$$;

-- ---------- where it meets the rest ----------

-- A deleted workout takes its comments along, and its notes, for its owner and for whoever was answered under it.
create or replace function public.social_workout_gone()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update inbox_items set deleted_at = now() where deleted_at is null and data ->> 'workout' = new.id::text
    and kind in ('workout_like', 'workout_comment', 'comment_reply')
    and user_id in (select new.user_id union select c.user_id from workout_comments c where c.workout_id = new.id);
  delete from workout_comments where workout_id = new.id;
  return null;
end;
$$;
drop trigger if exists social_workout_gone on public.workout_logs;
create trigger social_workout_gone after update of deleted_at on public.workout_logs
  for each row when (old.deleted_at is null and new.deleted_at is not null) execute function public.social_workout_gone();

-- Going public lets anyone follow, so the people already waiting are in.
create or replace function public.social_went_public()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update follows set status = 'active', answered_at = now() where to_user = new.user_id and status = 'pending';
  update inbox_items set deleted_at = now() where user_id = new.user_id and kind = 'follow_request' and deleted_at is null;
  return null;
end;
$$;
drop trigger if exists social_went_public on public.profiles;
create trigger social_went_public after update of account_visibility on public.profiles
  for each row when (old.account_visibility = 'private' and new.account_visibility = 'public') execute function public.social_went_public();

-- A blocked pair can't start coaching; the coach reads it as "not now".
create or replace function public.social_guard_coach()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if social_blocked(new.from_user, new.to_user) then return null; end if;
  return new;
end;
$$;
drop trigger if exists social_guard_coach on public.relationships;
create trigger social_guard_coach before insert on public.relationships
  for each row execute function public.social_guard_coach();

-- ---------- who may call what ----------

do $$
declare
  f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'social\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['social_me()', 'social_set(boolean,boolean,boolean)', 'social_search(text)', 'social_person(text)',
    'social_workouts(text,timestamptz,integer)', 'social_feed(text,timestamptz,uuid,integer)', 'social_workout(uuid)', 'social_credits(uuid[])',
    'social_list(text)', 'social_follow(text)', 'social_unfollow(text)', 'social_answer(text,boolean)',
    'social_remove_follower(text)', 'social_block(text)', 'social_unblock(text)', 'social_report(text,text,text)',
    'social_like(uuid,boolean)', 'social_my_counts(uuid[])', 'social_likers(uuid)']::regprocedure[] loop
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
