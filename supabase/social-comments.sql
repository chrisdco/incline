-- Comments under workouts (docs/decisions/FRIENDS.md). Run after social.sql, which holds the tables,
-- the counts on a card and what a block does to them. Safe to run again.
-- Who sees a comment: whoever sees the workout, unless either blocked the other or the writer left Friends.
-- Deleting removes the row and its text. A thread whose first comment is missing shows a line in its place.

-- One comment I may see, with whose workout it is under. The one place that decides it.
create or replace function public.comments_seen(p_me text, p_id uuid)
returns table (id uuid, user_id text, workout_id uuid, owner text, thread_id uuid, thread_at timestamptz, body text)
language sql
stable
security definer
set search_path = public
as $$
  select c.id, c.user_id, c.workout_id, l.user_id, coalesce(c.thread_id, c.id), coalesce(c.thread_at, c.created_at), c.body
  from workout_comments c cross join lateral social_logs(p_me, null, c.workout_id) l
  where c.id = p_id and social_comments_open(c.workout_id, l.user_id)
    and (c.user_id = p_me or social_viewer_of(p_me, c.user_id) is not null);
$$;

-- Null: the workout is gone, or not for me. The newest 300, oldest first.
create or replace function public.comments_list(p_workout uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_me text := auth.jwt() ->> 'sub';
  v_log record;
  v_open boolean;
begin
  if v_me is null or p_workout is null then return null; end if;
  select * into v_log from social_logs(v_me, null, p_workout);
  if not found then return null; end if;
  v_open := social_comments_open(p_workout, v_log.user_id);
  return jsonb_build_object('workout', v_log.name, 'handle', v_log.handle, 'person', left(v_log.person, 40), 'mine', v_log.user_id = v_me, 'open', v_open,
    'all_off', not coalesce((select comments from social_settings where user_id = v_log.user_id), true),
    'items', case when not v_open then '[]'::jsonb else (
      with who as materialized (
        select x.user_id from (select distinct user_id from workout_comments where workout_id = p_workout) x
        where x.user_id = v_me or social_viewer_of(v_me, x.user_id) is not null
      ), rows as materialized (
        select c.* from workout_comments c join who using (user_id) where c.workout_id = p_workout
          and not exists (select 1 from person_reports r where r.reporter = v_me and r.comment_id = c.id)
        order by c.created_at desc, c.id desc limit 300
      )
      select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'thread', c.thread_id, 'handle', p.handle, 'name', left(p.name, 40), 'photo', social_photo(c.user_id), 'mine', c.user_id = v_me,
          'text', c.body, 'at', c.created_at, 'thread_at', coalesce(c.thread_at, c.created_at),
          'likes', (select count(*) from comment_likes k where k.comment_id = c.id),
          'liked', exists (select 1 from comment_likes k where k.comment_id = c.id and k.user_id = v_me)) order by c.created_at, c.id), '[]')
      from rows c join profiles p on p.user_id = c.user_id) end);
end;
$$;

-- p_id comes from the phone, so sending twice is one comment. p_to: the comment it answers; replies stay one step deep.
-- ok, had (taken before, perhaps deleted since), or why not: gone (workout), off, reply_gone, limit, invalid. The phone keeps the text and says it.
create or replace function public.comments_add(p_id uuid, p_workout uuid, p_text text, p_to uuid default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me text := auth.jwt() ->> 'sub';
  v_text text := btrim(regexp_replace(coalesce(p_text, ''), E'(\\s*\\n){3,}', E'\n\n', 'g'), E' \n\r\t');
  v_owner text;
  v_to record;
  v_other text;
begin
  if v_me is null or p_id is null or p_workout is null then return 'gone'; end if;
  if exists (select 1 from comment_ids where id = p_id) then
    return case when exists (select 1 from comment_ids where id = p_id and user_id = v_me) then 'had' else 'invalid' end;
  end if;
  if char_length(v_text) not between 1 and 500 then return 'invalid'; end if;
  -- The same locks as a block by the owner or by who is answered, so nothing slips in behind one. Always in one order.
  select user_id into v_owner from workout_logs where id = p_workout;
  if v_owner is null then return 'gone'; end if;
  for v_other in select x.u from (select v_owner as u union select c.user_id from workout_comments c where c.id = p_to) x
    order by least(v_me, x.u), greatest(v_me, x.u) loop
    perform social_lock(v_me, v_other);
  end loop;
  if not exists (select 1 from social_logs(v_me, null, p_workout)) then return 'gone'; end if;
  if not social_comments_open(p_workout, v_owner) then return 'off'; end if;
  if p_to is not null then
    select * into v_to from comments_seen(v_me, p_to) s where s.workout_id = p_workout;
    if not found then return 'reply_gone'; end if;
  end if;
  if (select count(*) from comment_ids where user_id = v_me and created_at > now() - interval '1 hour') >= 30
    or (select count(*) from comment_ids where user_id = v_me and created_at > now() - interval '24 hours') >= 200 then return 'limit'; end if;
  insert into comment_ids (id, user_id) values (p_id, v_me) on conflict do nothing;
  if not found then return 'had'; end if;
  if p_to is null then
    insert into workout_comments (id, workout_id, user_id, body) values (p_id, p_workout, v_me, v_text) on conflict do nothing;
  else
    insert into workout_comments (id, workout_id, user_id, body, thread_id, thread_at, reply_to)
      values (p_id, p_workout, v_me, v_text, v_to.thread_id, v_to.thread_at, nullif(v_to.user_id, v_me)) on conflict do nothing;
  end if;
  return 'ok';
end;
$$;

-- My own anywhere, and anyone's under my workout. Nobody is told.
create or replace function public.comments_delete(p_id uuid)
returns boolean
language sql
security definer
set search_path = public
as $$
  delete from workout_comments c where c.id = p_id
    and (c.user_id = auth.jwt() ->> 'sub' or exists (select 1 from workout_logs w where w.id = c.workout_id and w.user_id = auth.jwt() ->> 'sub'));
  select auth.jwt() ->> 'sub' is not null;
$$;

create or replace function public.comments_like(p_id uuid, p_on boolean)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me text := auth.jwt() ->> 'sub';
begin
  if v_me is null or p_id is null or p_on is null then return 'gone'; end if;
  if not p_on then
    delete from comment_likes where comment_id = p_id and user_id = v_me;
    return 'ok';
  end if;
  if not exists (select 1 from comments_seen(v_me, p_id) s where s.user_id <> v_me) then return 'gone'; end if;
  if (select count(*) from comment_likes where user_id = v_me and created_at > now() - interval '24 hours') >= 500 then return 'limit'; end if;
  insert into comment_likes (comment_id, user_id) values (p_id, v_me) on conflict do nothing;
  return 'ok';
end;
$$;

-- Hidden for me from now on. Its words go along, so there is something to look at if it is deleted meanwhile.
create or replace function public.comments_report(p_id uuid, p_reason text, p_note text default '')
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me text := auth.jwt() ->> 'sub';
  v_c record;
begin
  if v_me is null then return false; end if;
  if exists (select 1 from person_reports where reporter = v_me and comment_id = p_id) then return true; end if;
  select * into v_c from comments_seen(v_me, p_id) s where s.user_id <> v_me;
  if not found then return false; end if;
  if (select count(*) from person_reports where reporter = v_me and created_at > now() - interval '24 hours') >= 20 then return false; end if;
  insert into person_reports (reporter, reported, reason, note, comment_id, quote)
    values (v_me, v_c.user_id, p_reason, left(btrim(coalesce(p_note, '')), 500), p_id, v_c.body);
  perform inbox_notify_admins('person_report', 'Someone reported a comment by @' || (select handle from profiles where user_id = v_c.user_id),
    'Reason: ' || p_reason || '. “' || v_c.body || '”', 'admin_person', jsonb_build_object('person', v_c.user_id), v_me);
  return true;
end;
$$;

-- Comments on or off: under all my workouts (p_workout null), or under one. Off hides what is there; on shows it again.
create or replace function public.comments_set(p_workout uuid, p_on boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me text := auth.jwt() ->> 'sub';
begin
  if v_me is null or p_on is null then return false; end if;
  if p_workout is null then
    update social_settings set comments = p_on where user_id = v_me;
    return found;
  end if;
  if not exists (select 1 from workout_logs where id = p_workout and user_id = v_me) then return false; end if;
  if p_on then
    delete from workout_comments_off where workout_id = p_workout;
  else
    insert into workout_comments_off (workout_id, user_id) values (p_workout, v_me) on conflict do nothing;
  end if;
  return true;
end;
$$;

-- For the account download: what I wrote, and what others wrote under my workouts.
create or replace function public.comments_export()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with me as (select auth.jwt() ->> 'sub' as id)
  select jsonb_build_object(
    'written', coalesce((select jsonb_agg(jsonb_build_object('text', c.body, 'at', c.created_at) order by c.created_at) from workout_comments c where c.user_id = me.id), '[]'),
    'received', coalesce((select jsonb_agg(jsonb_build_object('text', c.body, 'at', c.created_at, 'from', p.handle, 'workout', w.name) order by c.created_at)
      from workout_logs w join workout_comments c on c.workout_id = w.id and c.user_id <> w.user_id left join profiles p on p.user_id = c.user_id
      where w.user_id = me.id), '[]'))
  from me where me.id is not null;
$$;

-- For the owner and staff: what was reported about one account, and taking a reported comment away.
create or replace function public.comments_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from account_access where user_id = auth.jwt() ->> 'sub' and tier in ('owner', 'staff') and status = 'active');
$$;

create or replace function public.comments_reports(p_user text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case when comments_staff() then coalesce((
    select jsonb_agg(jsonb_build_object('id', r.id, 'at', r.created_at, 'reason', r.reason, 'note', r.note, 'from', p.handle, 'quote', r.quote,
      'there', exists (select 1 from workout_comments c where c.id = r.comment_id)) order by r.created_at desc)
    from (select * from person_reports where reported = p_user order by created_at desc limit 50) r left join profiles p on p.user_id = r.reporter), '[]') end;
$$;

create or replace function public.comments_remove_reported(p_report uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not comments_staff() then return false; end if;
  delete from workout_comments c using person_reports r where r.id = p_report and c.id = r.comment_id;
  return true;
end;
$$;

-- ---------- the inbox ----------

-- One note per writer and workout, one more for replies: "Leo commented on Leg day" with the words,
-- or how many are new since the last look. A deleted comment leaves the note too.
create or replace function public.comments_note(p_to text, p_from text, p_workout uuid, p_reply boolean, p_new boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key text := case when p_reply then 'reply:' else 'comment:' end || p_workout || ':' || p_from;
  v_kind text := case when p_reply then 'comment_reply' else 'workout_comment' end;
  v_seen timestamptz;
  v_n integer;
  v_text text;
  v_who text;
  v_name text;
begin
  if p_to is null or p_to = p_from then return; end if;
  perform pg_advisory_xact_lock(hashtext(p_to || v_key));
  select coalesce(read_at, (data ->> 'seen')::timestamptz) into v_seen from inbox_items where user_id = p_to and dedupe_key = v_key;
  select count(*) filter (where c.created_at > coalesce(v_seen, '-infinity')), (array_agg(c.body order by c.created_at desc))[1] into v_n, v_text
    from workout_comments c join workout_logs w on w.id = c.workout_id
    where c.workout_id = p_workout and c.user_id = p_from
      and case when p_reply then c.reply_to = p_to else w.user_id = p_to and c.reply_to is distinct from p_to end;
  if v_text is null then
    update inbox_items set deleted_at = coalesce(deleted_at, now()), body = '' where user_id = p_to and dedupe_key = v_key;
    return;
  end if;
  if p_new and (social_viewer(p_to, p_from) is null or not exists (select 1 from social_logs(p_to, null, p_workout))) then return; end if;
  select left(coalesce(nullif(btrim(name), ''), '@' || handle, 'Someone'), 40) into v_who from profiles where user_id = p_from;
  select left(coalesce(nullif(btrim(name), ''), 'your workout'), 50) into v_name from workout_logs where id = p_workout;
  v_name := case when p_reply then v_who || ' replied to you' || case when v_n > 1 then ' ' || v_n || ' times' else '' end
    when v_n > 1 then v_who || ' wrote ' || v_n || ' comments on ' || v_name else v_who || ' commented on ' || v_name end;
  v_text := '“' || left(v_text, 200) || case when char_length(v_text) > 200 then '…' else '' end || '”';
  if not p_new then
    update inbox_items set title = v_name, body = v_text where user_id = p_to and dedupe_key = v_key;
    return;
  end if;
  insert into inbox_items (user_id, kind, title, body, link, data, actor_id, dedupe_key)
    values (p_to, v_kind, v_name, v_text, 'comments', jsonb_build_object('workout', p_workout, 'seen', v_seen), p_from, v_key)
  on conflict (user_id, dedupe_key) where dedupe_key is not null do update set
    title = excluded.title, body = excluded.body, data = excluded.data, read_at = null, deleted_at = null, created_at = now();
end;
$$;

create or replace function public.comments_changed()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row workout_comments := case when tg_op = 'DELETE' then old else new end;
  v_owner text;
begin
  select user_id into v_owner from workout_logs where id = v_row.workout_id;
  -- Answering the owner is one note, not two.
  if v_row.reply_to is not null then perform comments_note(v_row.reply_to, v_row.user_id, v_row.workout_id, true, tg_op = 'INSERT'); end if;
  if v_owner is distinct from v_row.reply_to then perform comments_note(v_owner, v_row.user_id, v_row.workout_id, false, tg_op = 'INSERT'); end if;
  return null;
end;
$$;
drop trigger if exists comments_changed on public.workout_comments;
create trigger comments_changed after insert or delete on public.workout_comments
  for each row execute function public.comments_changed();

-- ---------- who may call what ----------

do $$
declare
  f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'comments\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['comments_list(uuid)', 'comments_add(uuid,uuid,text,uuid)', 'comments_delete(uuid)', 'comments_like(uuid,boolean)',
    'comments_report(uuid,text,text)', 'comments_set(uuid,boolean)', 'comments_export()',
    'comments_reports(text)', 'comments_remove_reported(uuid)']::regprocedure[] loop
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
