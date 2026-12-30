-- Deleting an account, checked against the real functions and tables (supabase/account-purge.sql).
-- Copies the fullest account to a made-up one, deletes the made-up one, and checks that nothing
-- names it any more and that everyone else has exactly what they had. Everything rolls back.
-- Raises on the first wrong answer, so "ok" means all passed:
--   npx supabase db query --project-ref <ref> --linked -f supabase/tests/account-purge.sql
begin;
create temp table purge_result (copied_tables int, copied_rows int, purged_rows int, empty_tables text) on commit drop;
do $$
declare
  me constant text := 'user_purge_test_00000000';
  src text; t record; cols text; vals text; n int; copied int := 0; tables int := 0; empties text[] := '{}';
  before jsonb := '{}'; after jsonb := '{}'; purged int; other text;
begin
  select user_id into src from (select user_id, count(*) c from public.workout_logs group by 1 order by 2 desc limit 1) s;
  if src is null then raise exception 'no account to copy'; end if;
  for t in select c.oid, c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' loop
    execute format('select count(*) from public.%I', t.relname) into n;
    before := before || jsonb_build_object(t.relname, n);
  end loop;

  -- No triggers or links while copying: the copy keeps its own links, because every uuid changes the same way.
  set local session_replication_role = replica;
  for t in
    select c.oid, c.relname from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'user_id' and not a.attisdropped
     where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
  loop
    select string_agg(format('%I', a.attname), ', ' order by a.attnum),
           string_agg(case
             when a.attname = 'user_id' then quote_literal(me)
             when a.atttypid = 'uuid'::regtype then format('md5(%I::text || ''purge'')::uuid', a.attname)
             when uniq.hit and a.atttypid in ('int8'::regtype, 'int4'::regtype) then format('-%I', a.attname)
             when uniq.hit and a.atttypid = 'text'::regtype then format('left(%I, 12) || ''zz9''', a.attname)
             else format('%I', a.attname) end, ', ' order by a.attnum)
      into cols, vals
      from pg_attribute a
      -- Part of a unique key that the person's own id does not already keep apart.
      cross join lateral (select exists (select 1 from pg_index i where i.indrelid = t.oid and i.indisunique and a.attnum = any (i.indkey::int2[])
        and not (select attnum from pg_attribute u where u.attrelid = t.oid and u.attname = 'user_id') = any (i.indkey::int2[])) as hit) uniq
     where a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped and a.attgenerated = '';
    execute format('insert into public.%I (%s) overriding system value select %s from public.%I where user_id = $1', t.relname, cols, vals, t.relname) using src;
    get diagnostics n = row_count;
    copied := copied + n;
    if n > 0 then tables := tables + 1; else empties := empties || t.relname::text; end if;
  end loop;
  set local session_replication_role = origin;

  -- Ties to other people, both ways round.
  select user_id into other from public.profiles where user_id not in (src, me) limit 1;
  if other is null then other := src; end if;
  insert into public.follows (from_user, to_user, status) values (me, other, 'active'), (other, me, 'active');
  insert into public.blocks (blocker, blocked) values (me, other), (other, me);
  insert into public.person_reports (reporter, reported, reason) values (me, other, 'spam'), (other, me, 'spam');

  -- What others got in their inbox about this person: by who did it, or by the username it opens.
  insert into public.inbox_items (user_id, kind, title, body, data, actor_id)
    select other, 'follow_request', 'Purge Test wants to follow you', me, jsonb_build_object('handle', h.handle), a.actor
      from public.handles h, (values (me), (null)) a (actor) where h.user_id = me limit 2;

  if copied < 50 then raise exception 'copied only % rows: this proves nothing', copied; end if;
  purged := public.purge_user_rows(me);
  for t in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname <> 'account_deletions' loop
    execute format('select count(*) from public.%I x where x::text like $1', t.relname) into n using '%' || me || '%';
    if n > 0 then raise exception '% still names the deleted account in % rows', t.relname, n; end if;
    execute format('select count(*) from public.%I', t.relname) into n;
    after := after || jsonb_build_object(t.relname, n);
    if n <> (before ->> t.relname)::int then raise exception '% had % rows for everyone else, now %', t.relname, before ->> t.relname, n; end if;
  end loop;
  insert into purge_result values (tables, copied, purged, array_to_string(empties, ', '));
end $$;
select 'ok' as result, * from purge_result;
rollback;
