-- Personal rows as two people, checked against the real policies and sync_push
-- (supabase/sync-schema.sql). Everything rolls back. Raises on the first wrong
-- answer, so "ok" means all passed:
--   npx supabase db query --project-ref <ref> --linked -f supabase/tests/sync-access.sql
begin;
do $test$
declare
  tables constant text[] := array['profiles','user_exercises','user_templates','user_template_exercises','user_programs',
    'user_program_workouts','user_active_program','user_preferences','workout_logs','set_entries','workout_photos',
    'bodyweight_entries','body_measurements','gyms','progression_decisions','coach_memory','meal_logs'];
  tpl uuid := gen_random_uuid();
  ex uuid := gen_random_uuid();
  prog uuid := gen_random_uuid();
  log uuid := gen_random_uuid();
  st uuid := gen_random_uuid();
  ids uuid[];
  t text;
  n integer;
  s text;
  refused boolean;
  rows_a jsonb;

  t0 constant text := '2026-01-05T10:00:00Z';
begin
  ids := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid()];
  -- One valid row per table, parents first. user_id says B on purpose: the server must ignore it.
  rows_a := jsonb_build_array(
    jsonb_build_array('profiles', jsonb_build_object('name', 'Ann')),
    jsonb_build_array('user_exercises', jsonb_build_object('id', ex, 'name', 'My curl', 'primary_muscle', 'biceps', 'equipment', 'dumbbell', 'category', 'strength')),
    jsonb_build_array('user_templates', jsonb_build_object('id', tpl, 'name', 'Push')),
    jsonb_build_array('user_template_exercises', jsonb_build_object('id', ids[1], 'template_id', tpl, 'ref_type', 'custom', 'user_exercise_id', ex)),
    jsonb_build_array('user_programs', jsonb_build_object('id', prog, 'name', 'Block')),
    jsonb_build_array('user_program_workouts', jsonb_build_object('id', ids[2], 'program_id', prog, 'ref_type', 'custom', 'user_template_id', tpl)),
    jsonb_build_array('user_active_program', jsonb_build_object('custom_program_id', prog, 'started_at', t0)),
    jsonb_build_array('user_preferences', jsonb_build_object('payload', '{"themeMode":"dark"}'::jsonb)),
    jsonb_build_array('workout_logs', jsonb_build_object('id', log, 'name', 'Push', 'started_at', t0)),
    jsonb_build_array('set_entries', jsonb_build_object('id', st, 'workout_log_id', log, 'ref_type', 'custom', 'user_exercise_id', ex, 'weight', 100, 'reps', 5)),
    jsonb_build_array('workout_photos', jsonb_build_object('id', ids[3], 'workout_log_id', log)),
    jsonb_build_array('bodyweight_entries', jsonb_build_object('id', ids[4], 'weight', 80, 'recorded_at', t0)),
    jsonb_build_array('body_measurements', jsonb_build_object('id', ids[5], 'metric', 'waist', 'value', 80, 'recorded_at', t0)),
    jsonb_build_array('gyms', jsonb_build_object('id', ids[6], 'name', 'Home', 'bar_weight', 20)),
    jsonb_build_array('progression_decisions', jsonb_build_object('id', ids[7], 'exercise_ref', 'catalog:1', 'remedy', 'reset', 'status', 'applied', 'source', 'user')),
    jsonb_build_array('coach_memory', jsonb_build_object('id', ids[8], 'kind', 'constraint', 'text', 'Bad knee', 'source', 'user', 'status', 'confirmed')),
    jsonb_build_array('meal_logs', jsonb_build_object('id', ids[9], 'meal_type', 'lunch', 'eaten_at', t0, 'items', '[{"id":"a","name":"Dal","kcal":180}]'::jsonb))
  );
  if jsonb_array_length(rows_a) <> cardinality(tables) then raise exception 'a table has no sample row'; end if;

  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"user_syncA","role":"authenticated"}', true);
  for n in 0 .. jsonb_array_length(rows_a) - 1 loop
    t := rows_a -> n ->> 0;
    select status || coalesce(' ' || message, '') into s from sync_push(t, jsonb_build_array(jsonb_build_object('op', 'upsert',
      'row', (rows_a -> n -> 1) || jsonb_build_object('user_id', 'user_syncB', 'updated_at', t0))));
    if s <> 'applied' then raise exception '% push: %', t, s; end if;
  end loop;

  -- B sees none of it, can't change or delete it, and can't write a row as A.
  perform set_config('request.jwt.claims', '{"sub":"user_syncB","role":"authenticated"}', true);
  foreach t in array tables loop
    execute format('select count(*) from %I where user_id like ''user_sync%%''', t) into n;
    if n <> 0 then raise exception 'B can read %', t; end if;
    execute format('update %I set updated_at = now()', t);
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'B can change %', t; end if;
    execute format('delete from %I', t);
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'B can delete from %', t; end if;
  end loop;
  refused := false;
  begin
    insert into workout_logs (id, user_id, name, started_at) values (gen_random_uuid(), 'user_syncA', 'x', now());
  exception when insufficient_privilege then refused := true; end;
  if not refused then raise exception 'B could write a row as A'; end if;
  -- Knowing A's row id does not help either: the push is refused, A's row stays.
  select status into s from sync_push('set_entries', jsonb_build_array(jsonb_build_object('op', 'upsert', 'row',
    jsonb_build_object('id', st, 'workout_log_id', log, 'ref_type', 'catalog', 'catalog_external_id', 'x', 'weight', 1, 'updated_at', '2027-01-01T00:00:00Z'))));
  if s <> 'error' then raise exception 'B''s push over A''s set: %', s; end if;
  select status into s from sync_push('set_entries', jsonb_build_array(jsonb_build_object('op', 'delete', 'row',
    jsonb_build_object('id', st, 'updated_at', '2027-01-01T00:00:00Z'))));
  if s <> 'absent' then raise exception 'B''s delete of A''s set: %', s; end if;

  -- B's own rows only ever belong to B's own workout, routine and exercise.
  select status into s from sync_push('set_entries', jsonb_build_array(jsonb_build_object('op', 'upsert', 'row',
    jsonb_build_object('id', gen_random_uuid(), 'workout_log_id', log, 'ref_type', 'catalog', 'catalog_external_id', 'x', 'weight', 1, 'reps', 1, 'updated_at', t0))));
  if s <> 'error' then raise exception 'B''s set in A''s workout: %', s; end if;
  select status into s from sync_push('user_template_exercises', jsonb_build_array(jsonb_build_object('op', 'upsert', 'row',
    jsonb_build_object('id', gen_random_uuid(), 'template_id', tpl, 'ref_type', 'catalog', 'catalog_external_id', 'x', 'updated_at', t0))));
  if s <> 'error' then raise exception 'B''s row in A''s routine: %', s; end if;

  -- Back to A, two devices: the later edit wins, whichever arrives first.
  perform set_config('request.jwt.claims', '{"sub":"user_syncA","role":"authenticated"}', true);
  select string_agg(status, ',' order by idx) into s from sync_push('workout_logs', jsonb_build_array(
    jsonb_build_object('op', 'upsert', 'row', jsonb_build_object('id', log, 'name', 'later', 'started_at', t0, 'updated_at', '2026-01-05T12:00:00Z')),
    jsonb_build_object('op', 'upsert', 'row', jsonb_build_object('id', log, 'name', 'earlier', 'started_at', t0, 'updated_at', '2026-01-05T11:00:00Z')),
    jsonb_build_object('op', 'delete', 'row', jsonb_build_object('id', log, 'updated_at', '2026-01-05T11:30:00Z')),
    jsonb_build_object('op', 'upsert', 'row', jsonb_build_object('id', log, 'name', 'tie', 'started_at', t0, 'updated_at', '2026-01-05T12:00:00Z')),
    jsonb_build_object('op', 'upsert', 'row', jsonb_build_object('id', gen_random_uuid(), 'updated_at', t0)),
    jsonb_build_object('op', 'delete', 'row', jsonb_build_object('id', log, 'updated_at', '2026-01-05T13:00:00Z')),
    jsonb_build_object('op', 'upsert', 'row', jsonb_build_object('id', log, 'name', 'edit before the delete', 'started_at', t0, 'deleted_at', null, 'updated_at', '2026-01-05T12:30:00Z'))));
  if s <> 'applied,stale,stale,stale,error,applied,stale' then raise exception 'last write wins: %', s; end if;
  if not exists (select 1 from workout_logs where id = log and name = 'later' and deleted_at is not null) then raise exception 'wrong winner'; end if;

  -- A workout logged offline arrives after a newer one: older updated_at, but
  -- synced_at puts it after everything another device has already read.
  perform sync_push('workout_logs', jsonb_build_array(jsonb_build_object('op', 'upsert', 'row',
    jsonb_build_object('id', ids[1], 'name', 'online', 'started_at', t0, 'updated_at', '2026-02-02T10:00:00Z'))));
  perform sync_push('workout_logs', jsonb_build_array(jsonb_build_object('op', 'upsert', 'row',
    jsonb_build_object('id', ids[2], 'name', 'offline', 'started_at', t0, 'updated_at', '2026-02-01T10:00:00Z', 'synced_at', '2000-01-01T00:00:00Z'))));
  if (select synced_at from workout_logs where id = ids[2]) <= (select synced_at from workout_logs where id = ids[1]) then
    raise exception 'a late row landed behind the pull position';
  end if;

  -- Nobody signed in.
  perform set_config('request.jwt.claims', '{}', true);
  refused := false;
  begin perform * from sync_push('workout_logs', '[]'); exception when others then refused := true; end;
  if not refused then raise exception 'signed out could push'; end if;
  foreach t in array tables loop
    execute format('select count(*) from %I', t) into n;
    if n <> 0 then raise exception 'signed out can read %', t; end if;
  end loop;
end $test$;
rollback;
select 'ok' as sync_access;
