-- Who can do what with coach links, checked against the real policies (supabase/relationships.sql).
-- Everything rolls back. Raises on the first wrong answer, so "ok" means all passed:
--   npx supabase db query --project-ref <ref> --linked -f supabase/tests/coach-access.sql
begin;
do $test$
declare
  l uuid;
  l2 uuid;
  n integer;
  refused boolean;
  stmt text;
begin
  if coach_invite('user_coachC', 'user_coachF', 'Chris') <> 'sent' then raise exception 'not sent'; end if;
  if coach_invite('user_coachC', 'user_coachF', 'Chris') <> 'open' then raise exception 'invited twice'; end if;
  select id into l from relationships where from_user = 'user_coachC';
  select count(*) into n from inbox_items where user_id = 'user_coachF' and kind = 'coach_invite';
  if n <> 1 then raise exception 'friend should have 1 note, has %', n; end if;
  set local role authenticated;

  -- The coach can't accept for the friend, choose scopes, write the table or invite past the function.
  perform set_config('request.jwt.claims', '{"sub":"user_coachC","role":"authenticated"}', true);
  if coach_answer(l, true, '{view_training}') then raise exception 'coach accepted their own invite'; end if;
  if coach_set_scopes(l, '{view_training}') or coach_set_scope(l, 'message', true) then raise exception 'coach set scopes'; end if;
  foreach stmt in array array[
    format('update relationships set status = ''active'' where id = %L', l),
    'insert into relationships (from_user, to_user, from_name) values (''user_coachC'', ''x'', ''x'')',
    format('delete from relationships where id = %L', l),
    'select coach_invite(''user_coachC'', ''user_coachX'', ''Chris'')',
    'select coach_person_name(''user_coachF'')'
  ] loop
    refused := false;
    begin execute stmt; exception when insufficient_privilege then refused := true; end;
    if not refused then raise exception 'should be refused: %', stmt; end if;
  end loop;

  -- A stranger sees nothing and can't answer or end it.
  perform set_config('request.jwt.claims', '{"sub":"user_coachX","role":"authenticated"}', true);
  select count(*) into n from relationships where id = l;
  if n <> 0 then raise exception 'stranger sees the link'; end if;
  if coach_answer(l, true, '{view_training}') or coach_end(l) then raise exception 'stranger changed the link'; end if;

  -- Nobody signed in.
  perform set_config('request.jwt.claims', '{}', true);
  if coach_answer(l, true, '{}') or coach_end(l) then raise exception 'signed out changed the link'; end if;

  -- The friend accepts with one scope; an unknown scope refuses the whole answer.
  perform set_config('request.jwt.claims', '{"sub":"user_coachF","role":"authenticated"}', true);
  refused := false;
  begin perform coach_answer(l, true, '{view_photos}'); exception when check_violation then refused := true; end;
  if not refused then raise exception 'unknown scope accepted'; end if;
  if not coach_answer(l, true, '{view_training,view_training}') then raise exception 'friend could not accept'; end if;
  if coach_answer(l, false) then raise exception 'answered twice'; end if;
  if (select scopes from relationships where id = l) <> '{view_training}' then raise exception 'scopes wrong'; end if;
  if not coach_set_scopes(l, '{}') then raise exception 'friend could not change scopes'; end if;
  if (select cardinality(scopes) from relationships where id = l) <> 0 then raise exception 'scopes not cleared'; end if;

  -- One switch at a time; an older app's list leaves the scopes it doesn't know alone.
  if not coach_set_scope(l, 'message', true) or not coach_set_scope(l, 'message', true) then raise exception 'could not flip one scope'; end if;
  if (select scopes from relationships where id = l) <> '{message}' then raise exception 'flipped twice, stored twice'; end if;
  perform coach_set_scopes(l, '{view_training}');
  if not (select scopes @> '{message,view_training}' and cardinality(scopes) = 2 from relationships where id = l) then raise exception 'an older app removed a scope'; end if;
  perform coach_set_scope(l, 'view_training', false);
  if (select scopes from relationships where id = l) <> '{message}' then raise exception 'the wrong scope went off'; end if;
  refused := false;
  begin perform coach_set_scope(l, 'view_photos', true); exception when check_violation then refused := true; end;
  if not refused then raise exception 'unknown scope switched on'; end if;
  if coach_set_scope(l, null, true) then raise exception 'no scope counted as one'; end if;

  -- One coach at a time: a second may ask, and is answered once the first has stopped.
  reset role;
  if coach_invite('user_coachD', 'user_coachF', 'Dana') <> 'sent' then raise exception 'second coach could not ask'; end if;
  select id into l2 from relationships where from_user = 'user_coachD';
  set local role authenticated;
  if coach_answer(l2, true, '{view_training}') then raise exception 'two coaches at once'; end if;
  if not coach_answer(l2, false) then raise exception 'could not decline the second'; end if;

  -- The friend leaves: ended, nothing shared, and the coach can't ask again this week.
  perform coach_set_scopes(l, '{view_training,view_friction}');
  if not coach_end(l) or coach_end(l) then raise exception 'ending went wrong'; end if;
  if (select status || cardinality(scopes) from relationships where id = l) <> 'ended0' then raise exception 'not ended clean'; end if;
  if coach_set_scopes(l, '{view_training}') or coach_set_scope(l, 'message', true) then raise exception 'scopes set after the end'; end if;
  reset role;
  if coach_invite('user_coachC', 'user_coachF', 'Chris') <> 'wait' then raise exception 'could ask again at once'; end if;
  select count(*) into n from inbox_items where user_id = 'user_coachC' and kind = 'coach_update';
  if n <> 2 then raise exception 'coach should have 2 notes, has %', n; end if;

  -- The coach takes back an unanswered invite: its note goes, and they may ask again.
  perform coach_invite('user_coachC', 'user_coachG', 'Chris');
  select id into l from relationships where to_user = 'user_coachG';
  perform set_config('request.jwt.claims', '{"sub":"user_coachC","role":"authenticated"}', true);
  if not coach_end(l) then raise exception 'coach could not take it back'; end if;
  if exists (select 1 from inbox_items where user_id = 'user_coachG' and deleted_at is null) then raise exception 'dead invite still in the inbox'; end if;
  if coach_invite('user_coachC', 'user_coachG', 'Chris') <> 'sent' then raise exception 'could not ask again'; end if;

  -- Deleting either account removes its links.
  perform purge_user_rows('user_coachF');
  if exists (select 1 from relationships where to_user = 'user_coachF') then raise exception 'link survived the friend'; end if;
  perform purge_user_rows('user_coachC');
  if exists (select 1 from relationships where from_user = 'user_coachC') then raise exception 'link survived the coach'; end if;
end;
$test$;
rollback;
select 'ok' as coach_access;
