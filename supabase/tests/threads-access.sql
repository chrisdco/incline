-- Who can do what with messages, checked against the real policies (supabase/threads.sql).
-- Everything rolls back. Raises on the first wrong answer, so "ok" means all passed:
--   npx supabase db query --project-ref <ref> --linked -f supabase/tests/threads-access.sql
begin;
do $test$
declare
  t uuid := gen_random_uuid();
  m uuid := gen_random_uuid();
  n integer;
  refused boolean;
  stmt text;
begin
  insert into account_access (user_id, tier, status) values ('user_threadsstaff', 'staff', 'active');
  set local role authenticated;

  -- A writes twice, and a retry changes nothing.
  perform set_config('request.jwt.claims', '{"sub":"user_threadsA","role":"authenticated"}', true);
  perform thread_send(t, m, '  Hello  ', null, 'bug', '{"type":"workout","id":"1","label":"Push day"}', '{"platform":"test"}');
  perform thread_send(t, m, 'Hello', null, 'bug');
  perform thread_send(t, gen_random_uuid(), 'And another thing');
  select count(*) into n from thread_messages where thread_id = t;
  if n <> 2 then raise exception 'A should see 2 messages, saw %', n; end if;
  if not exists (select 1 from thread_messages where id = m and body = 'Hello' and not from_team) then raise exception 'text not trimmed'; end if;

  -- A can't write the tables, see who replied, or speak for Incline.
  foreach stmt in array array[
    format('insert into thread_messages (id, thread_id, author_id, from_team, body, created_at) values (gen_random_uuid(), %L, ''x'', true, ''hi'', now())', t),
    format('update threads set status = ''closed'' where id = %L', t),
    format('delete from thread_messages where thread_id = %L', t),
    format('insert into thread_members (thread_id, user_id) values (%L, ''user_threadsB'')', t),
    'select author_id from thread_messages limit 1',
    format('select thread_reply(%L, gen_random_uuid(), ''hi'', ''x'')', t),
    format('select thread_add(''user_threadsB'', %L, gen_random_uuid(), ''hi'', null, null, null, null)', t)
  ] loop
    refused := false;
    begin execute stmt; exception when insufficient_privilege then refused := true; end;
    if not refused then raise exception 'should be refused: %', stmt; end if;
  end loop;

  -- B sees nothing and can't join in, even knowing the id.
  perform set_config('request.jwt.claims', '{"sub":"user_threadsB","role":"authenticated"}', true);
  select (select count(*) from threads where id = t) + (select count(*) from thread_messages where thread_id = t)
       + (select count(*) from thread_members where thread_id = t) into n;
  if n <> 0 then raise exception 'B can see A''s thread'; end if;
  refused := false;
  begin perform thread_send(t, gen_random_uuid(), 'me too'); exception when insufficient_privilege then refused := true; end;
  if not refused then raise exception 'B could write in A''s thread'; end if;

  -- Nobody signed in.
  perform set_config('request.jwt.claims', '{}', true);
  refused := false;
  begin perform thread_send(gen_random_uuid(), gen_random_uuid(), 'hi'); exception when others then refused := true; end;
  if not refused then raise exception 'signed out could write'; end if;

  -- Staff got one note for the two messages; after reading it, the next message tells them again.
  reset role;
  select count(*) into n from inbox_items where user_id = 'user_threadsstaff' and kind = 'message_new';
  if n <> 1 then raise exception 'staff should have 1 note, has %', n; end if;
  update inbox_items set read_at = now() where user_id = 'user_threadsstaff';
  perform thread_add('user_threadsA', t, gen_random_uuid(), 'Still there?', null, null, null, null);
  select count(*) into n from inbox_items where user_id = 'user_threadsstaff' and kind = 'message_new';
  if n <> 2 then raise exception 'staff should have 2 notes, has %', n; end if;

  -- A reply reaches A once, and marks the thread answered.
  m := gen_random_uuid();
  if not thread_reply(t, m, 'On it', 'user_threadsstaff') or not thread_reply(t, m, 'On it', 'user_threadsstaff') then raise exception 'reply failed'; end if;
  select count(*) into n from inbox_items where user_id = 'user_threadsA' and kind = 'message_reply';
  if n <> 1 then raise exception 'A should have 1 reply note, has %', n; end if;
  if (select status from threads where id = t) <> 'answered' then raise exception 'not answered'; end if;

  -- 30 an hour.
  refused := false;
  begin
    for i in 1..31 loop perform thread_add('user_threadsA', t, gen_random_uuid(), 'again', null, null, null, null); end loop;
  exception when program_limit_exceeded then refused := true; end;
  if not refused then raise exception 'no rate limit'; end if;

  -- Feedback from older app versions arrives as a thread.
  m := gen_random_uuid();
  insert into feedback (id, user_id, kind, message, created_at) values (m, 'user_threadsB', 'idea', 'From an old app', now());
  if not exists (select 1 from threads where id = m and topic = 'idea') then raise exception 'feedback not turned into a thread'; end if;

  -- Deleting the account takes the conversation with it.
  perform purge_user_rows('user_threadsA');
  if exists (select 1 from thread_messages where thread_id = t) then raise exception 'messages survived account deletion'; end if;
end;
$test$;
rollback;
select 'ok' as threads_access;
