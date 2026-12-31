-- Who can do what with a coach's suggestions, checked against the real policies (supabase/coach-suggestions.sql).
-- Everything rolls back. Raises on the first wrong answer, so "ok" means all passed:
--   npx supabase db query --project-ref <ref> --linked -f supabase/tests/coach-suggestions-access.sql
begin;
do $test$
declare
  l uuid;
  a uuid;
  b uuid;
  r1 uuid := gen_random_uuid();
  r2 uuid := gen_random_uuid();
  n integer;
  refused boolean;
  stmt text;
begin
  perform coach_invite('user_sugC', 'user_sugF', 'Chris');
  select id into l from relationships where from_user = 'user_sugC';
  if coach_suggest('user_sugC', 'user_sugF', r1, 'Pull day', 'Why', '{}', 2) <> 'closed' then raise exception 'sent before the yes'; end if;
  perform set_config('request.jwt.claims', '{"sub":"user_sugF","role":"authenticated"}', true);
  perform coach_answer(l, true, '{view_training}');
  if coach_suggest('user_sugC', 'user_sugF', r1, 'Pull day', 'Why', '{}', 2) <> 'closed' then raise exception 'sent without the scope'; end if;
  perform coach_set_scope(l, 'edit_plans', true);

  -- One waiting per routine: the second takes the first one's place, note included.
  if coach_suggest('user_sugC', 'user_sugF', r1, 'Pull day', 'Why', '{}', 2) <> 'sent' then raise exception 'not sent'; end if;
  select id into a from coach_suggestions where to_user = 'user_sugF';
  if coach_suggest('user_sugC', 'user_sugF', r1, 'Pull day', 'Better', '{}', 3) <> 'sent' then raise exception 'second not sent'; end if;
  select id into b from coach_suggestions where to_user = 'user_sugF' and status = 'open';
  if (select status from coach_suggestions where id = a) <> 'replaced' then raise exception 'first not replaced'; end if;
  select count(*) into n from inbox_items where user_id = 'user_sugF' and kind = 'coach_suggestion' and deleted_at is null;
  if n <> 1 then raise exception 'should have 1 note, has %', n; end if;

  -- Nobody writes the table or calls the sending function; strangers and the coach read nothing here.
  set local role authenticated;
  foreach stmt in array array[
    format('update coach_suggestions set status = ''applied'' where id = %L', b),
    format('delete from coach_suggestions where id = %L', b),
    format('select coach_suggest(''user_sugC'', ''user_sugF'', %L, ''x'', ''x'', ''{}'', 1)', r2),
    format('select coach_suggestion_forget(%L)', b)
  ] loop
    refused := false;
    begin execute stmt; exception when insufficient_privilege then refused := true; end;
    if not refused then raise exception 'should be refused: %', stmt; end if;
  end loop;
  if (select count(*) from coach_suggestions) <> 2 then raise exception 'cannot read my own'; end if;
  perform set_config('request.jwt.claims', '{"sub":"user_sugX","role":"authenticated"}', true);
  if exists (select 1 from coach_suggestions) then raise exception 'stranger reads'; end if;
  if coach_suggestion_answer(b, 'applied', 3) <> 'gone' or coach_suggestion_withdraw(b) then raise exception 'stranger answered'; end if;
  perform set_config('request.jwt.claims', '{}', true);
  if coach_suggestion_answer(b, 'applied', 3) <> 'gone' or coach_suggestion_withdraw(b) then raise exception 'signed out answered'; end if;
  perform set_config('request.jwt.claims', '{"sub":"user_sugC","role":"authenticated"}', true);
  if coach_suggestion_answer(b, 'applied', 3) <> 'gone' then raise exception 'coach answered for them'; end if;

  -- Seen, part of it applied, undone, applied again: the coach hears once.
  perform set_config('request.jwt.claims', '{"sub":"user_sugF","role":"authenticated"}', true);
  if coach_suggestion_withdraw(b) then raise exception 'person withdrew it'; end if;
  -- Asked in two steps: one statement doesn't see its own changes.
  if coach_suggestion_answer(b, 'seen') <> 'open' then raise exception 'seen changed the status'; end if;
  if (select seen_at from coach_suggestions where id = b) is null then raise exception 'seen not kept'; end if;
  if coach_suggestion_answer(b, 'replaced') <> 'open' then raise exception 'made-up status taken'; end if;
  if coach_suggestion_answer(b, 'part', 99, '{"loads":[]}') <> 'part' then raise exception 'part went wrong'; end if;
  if (select taken from coach_suggestions where id = b) <> 3 then raise exception 'more taken than sent'; end if;
  if coach_suggestion_answer(b, 'open') <> 'open' then raise exception 'undo went wrong'; end if;
  if (select answer from coach_suggestions where id = b) is not null then raise exception 'undo kept the answer'; end if;
  if not exists (select 1 from inbox_items where user_id = 'user_sugF' and data ->> 'suggestion' = b::text and deleted_at is null) then raise exception 'undo left no note'; end if;
  if coach_suggestion_answer(b, 'applied', 3) <> 'applied' then raise exception 'not applied'; end if;
  -- "Keep mine" from a phone that hadn't heard changes nothing; from the one that undid it, it counts.
  if coach_suggestion_answer(b, 'kept') <> 'applied' then raise exception 'an older phone took it back'; end if;
  if coach_suggestion_answer(b, 'kept', 0, '{"undone":true}') <> 'kept' then raise exception 'undone and kept was refused'; end if;
  if coach_suggestion_answer(b, 'applied', 3) <> 'applied' then raise exception 'not applied again'; end if;
  -- Applied offline before the newer one came: true all the same. Undone after that: nothing to reopen.
  if coach_suggestion_answer(a, 'kept') <> 'replaced' then raise exception 'kept a replaced one'; end if;
  if coach_suggestion_answer(a, 'applied', 2) <> 'applied' then raise exception 'late apply lost'; end if;
  reset role;
  select count(*) into n from inbox_items where user_id = 'user_sugC' and dedupe_key = 'coach_suggestion_answer:' || b;
  if n <> 1 then raise exception 'coach should hear once, heard %', n; end if;

  -- Taken back, and then ended: what waits goes, what was applied stays.
  perform coach_suggest('user_sugC', 'user_sugF', r2, 'Leg day', 'Why', '{}', 1);
  select id into a from coach_suggestions where target = r2;
  perform set_config('request.jwt.claims', '{"sub":"user_sugC","role":"authenticated"}', true);
  if not coach_suggestion_withdraw(a) or coach_suggestion_withdraw(a) then raise exception 'taking back went wrong'; end if;
  perform coach_suggest('user_sugC', 'user_sugF', r2, 'Leg day', 'Why', '{}', 1);
  perform set_config('request.jwt.claims', '{"sub":"user_sugF","role":"authenticated"}', true);
  perform coach_set_scope(l, 'message', true);
  if not exists (select 1 from coach_suggestions where to_user = 'user_sugF' and status = 'open') then raise exception 'another switch withdrew it'; end if;
  perform coach_set_scope(l, 'edit_plans', false);
  if exists (select 1 from coach_suggestions where to_user = 'user_sugF' and status = 'open') then raise exception 'still open without the scope'; end if;
  if exists (select 1 from inbox_items where user_id = 'user_sugF' and kind = 'coach_suggestion' and deleted_at is null) then raise exception 'dead note left'; end if;
  if (select status from coach_suggestions where id = b) <> 'applied' then raise exception 'applied one changed'; end if;
  if coach_suggestion_answer(b, 'open') <> 'kept' then raise exception 'reopened with nobody behind it'; end if;

  -- Thirty a day.
  perform coach_set_scope(l, 'edit_plans', true);
  for n in 1..40 loop exit when coach_suggest('user_sugC', 'user_sugF', r2, 'Leg day', 'Why', '{}', 1) = 'limit'; end loop;
  if (select count(*) from coach_suggestions where link = l) <> 30 then raise exception 'limit is off'; end if;

  perform purge_user_rows('user_sugF');
  if exists (select 1 from coach_suggestions where to_user = 'user_sugF') then raise exception 'survived the account'; end if;
end;
$test$;
rollback;
select 'ok' as coach_suggestions_access;
