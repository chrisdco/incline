-- Who can do what with coach links, checked against the real policies (supabase/relationships.sql).
-- Everything rolls back. Raises on the first wrong answer, so "ok" means all passed:
--   npx supabase db query --project-ref <ref> --linked -f supabase/tests/coach-access.sql
begin;
do $test$
declare
  l uuid;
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
  if coach_set_scopes(l, '{view_training}') then raise exception 'coach set scopes'; end if;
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

  -- The friend leaves: ended, nothing shared, and the coach can't ask again this week.
  perform coach_set_scopes(l, '{view_training,view_friction}');
  if not coach_end(l) or coach_end(l) then raise exception 'ending went wrong'; end if;
  if (select status || cardinality(scopes) from relationships where id = l) <> 'ended0' then raise exception 'not ended clean'; end if;
  if coach_set_scopes(l, '{view_training}') then raise exception 'scopes set after the end'; end if;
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
