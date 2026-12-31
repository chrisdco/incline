-- Friends as four people, checked against the real functions (supabase/social.sql, social-comments.sql, social-media.sql).
-- Everything rolls back. Raises on the first wrong answer, so "ok" means all passed:
--   npx supabase db query --project-ref <ref> --linked -f supabase/tests/social-access.sql
begin;
-- canSee() in src/contracts/social/visibility.ts, every combination. social-people.test.ts checks these same lines.
create temp table can_see (viewer text, account text, section text, item text, ok boolean) on commit drop;
insert into can_see values
    ('self', 'private', 'everyone', null, true),
    ('self', 'private', 'everyone', 'everyone', true),
    ('self', 'private', 'everyone', 'followers', true),
    ('self', 'private', 'everyone', 'only_me', true),
    ('self', 'private', 'followers', null, true),
    ('self', 'private', 'followers', 'everyone', true),
    ('self', 'private', 'followers', 'followers', true),
    ('self', 'private', 'followers', 'only_me', true),
    ('self', 'private', 'only_me', null, true),
    ('self', 'private', 'only_me', 'everyone', true),
    ('self', 'private', 'only_me', 'followers', true),
    ('self', 'private', 'only_me', 'only_me', true),
    ('self', 'public', 'everyone', null, true),
    ('self', 'public', 'everyone', 'everyone', true),
    ('self', 'public', 'everyone', 'followers', true),
    ('self', 'public', 'everyone', 'only_me', true),
    ('self', 'public', 'followers', null, true),
    ('self', 'public', 'followers', 'everyone', true),
    ('self', 'public', 'followers', 'followers', true),
    ('self', 'public', 'followers', 'only_me', true),
    ('self', 'public', 'only_me', null, true),
    ('self', 'public', 'only_me', 'everyone', true),
    ('self', 'public', 'only_me', 'followers', true),
    ('self', 'public', 'only_me', 'only_me', true),
    ('follower', 'private', 'everyone', null, true),
    ('follower', 'private', 'everyone', 'everyone', true),
    ('follower', 'private', 'everyone', 'followers', true),
    ('follower', 'private', 'everyone', 'only_me', false),
    ('follower', 'private', 'followers', null, true),
    ('follower', 'private', 'followers', 'everyone', true),
    ('follower', 'private', 'followers', 'followers', true),
    ('follower', 'private', 'followers', 'only_me', false),
    ('follower', 'private', 'only_me', null, false),
    ('follower', 'private', 'only_me', 'everyone', true),
    ('follower', 'private', 'only_me', 'followers', true),
    ('follower', 'private', 'only_me', 'only_me', false),
    ('follower', 'public', 'everyone', null, true),
    ('follower', 'public', 'everyone', 'everyone', true),
    ('follower', 'public', 'everyone', 'followers', true),
    ('follower', 'public', 'everyone', 'only_me', false),
    ('follower', 'public', 'followers', null, true),
    ('follower', 'public', 'followers', 'everyone', true),
    ('follower', 'public', 'followers', 'followers', true),
    ('follower', 'public', 'followers', 'only_me', false),
    ('follower', 'public', 'only_me', null, false),
    ('follower', 'public', 'only_me', 'everyone', true),
    ('follower', 'public', 'only_me', 'followers', true),
    ('follower', 'public', 'only_me', 'only_me', false),
    ('signed_in', 'private', 'everyone', null, false),
    ('signed_in', 'private', 'everyone', 'everyone', false),
    ('signed_in', 'private', 'everyone', 'followers', false),
    ('signed_in', 'private', 'everyone', 'only_me', false),
    ('signed_in', 'private', 'followers', null, false),
    ('signed_in', 'private', 'followers', 'everyone', false),
    ('signed_in', 'private', 'followers', 'followers', false),
    ('signed_in', 'private', 'followers', 'only_me', false),
    ('signed_in', 'private', 'only_me', null, false),
    ('signed_in', 'private', 'only_me', 'everyone', false),
    ('signed_in', 'private', 'only_me', 'followers', false),
    ('signed_in', 'private', 'only_me', 'only_me', false),
    ('signed_in', 'public', 'everyone', null, true),
    ('signed_in', 'public', 'everyone', 'everyone', true),
    ('signed_in', 'public', 'everyone', 'followers', false),
    ('signed_in', 'public', 'everyone', 'only_me', false),
    ('signed_in', 'public', 'followers', null, false),
    ('signed_in', 'public', 'followers', 'everyone', true),
    ('signed_in', 'public', 'followers', 'followers', false),
    ('signed_in', 'public', 'followers', 'only_me', false),
    ('signed_in', 'public', 'only_me', null, false),
    ('signed_in', 'public', 'only_me', 'everyone', true),
    ('signed_in', 'public', 'only_me', 'followers', false),
    ('signed_in', 'public', 'only_me', 'only_me', false);

create function pg_temp.act_as(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', case when p_user is null then '{}' else json_build_object('sub', p_user, 'role', 'authenticated')::text end, true);
$$;
create function pg_temp.want(p_what text, p_got text, p_want text) returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then raise exception '%: got %, want %', p_what, coalesce(p_got, 'null'), coalesce(p_want, 'null'); end if;
end;
$$;

-- Ann asks. Ben is private. Cleo is public. Dan has no username.
do $test$
declare
  n integer;
  refused boolean;
  stmt text;
  u text;
  w_old uuid := gen_random_uuid();
  w_new uuid := gen_random_uuid();
  w_open uuid := gen_random_uuid();
  w_twin uuid := gen_random_uuid();
  w_ahead uuid := gen_random_uuid();
begin
  select count(*) into n from can_see where social_can_see(viewer, account, section, item) is distinct from ok;
  perform pg_temp.want('truth table rows that differ', n::text, '0');
  if social_can_see(null, 'public', 'everyone') then raise exception 'a stranger sees something'; end if;

  -- Usernames and profiles. Switching on needs a username.
  foreach u in array array['ann', 'ben', 'cleo'] loop
    perform pg_temp.act_as('user_soc_' || u);
    if not (claim_handle('zz_soc_' || u) ->> 'ok')::boolean then raise exception 'no username for %', u; end if;
    update profiles set name = initcap(u) || ' Soctest', bio = 'hi from ' || u, goal = 'strength' where user_id = 'user_soc_' || u;
  end loop;
  update profiles set account_visibility = 'public' where user_id = 'user_soc_cleo';
  perform pg_temp.act_as('user_soc_dan');
  perform pg_temp.want('on without a username', social_set(true) ->> 'on', 'false');

  -- Nobody is findable before they switch it on, and nobody off can look.
  perform pg_temp.act_as('user_soc_ann');
  perform pg_temp.want('follow while off', social_follow('zz_soc_ben'), 'off');
  perform pg_temp.want('ann on', social_set(true) ->> 'on', 'true');
  perform pg_temp.want('ben before he is on', social_person('zz_soc_ben')::text, null);
  perform pg_temp.want('search before', social_search('soctest')::text, '[]');
  perform pg_temp.act_as('user_soc_ben'); perform social_set(true);
  perform pg_temp.act_as('user_soc_cleo'); perform social_set(true);
  update social_settings set started_at = now() - interval '2 days' where user_id in ('user_soc_ben', 'user_soc_cleo');

  -- One workout from before Ben switched it on, one after, one still running.
  insert into workout_logs (id, user_id, name, started_at, ended_at, duration_seconds, total_volume, notes, created_at, updated_at) values
    (w_old, 'user_soc_ben', 'Old', now() - interval '9 days', now() - interval '9 days' + interval '1 hour', 3600, 100, 'secret note', now(), now()),
    (w_new, 'user_soc_ben', 'New', now() - interval '1 day', now() - interval '1 day' + interval '1 hour', 3600, 300, 'secret note', now(), now()),
    (w_open, 'user_soc_ben', 'Running', now() - interval '1 hour', null, 0, 0, '', now(), now());
  insert into set_entries (id, user_id, workout_log_id, ref_type, catalog_external_id, set_index, weight, reps, completed, set_type, created_at, updated_at)
    select gen_random_uuid(), 'user_soc_ben', w_new, 'catalog', (select min(external_id) from exercises), x.i, x.kg, x.reps, x.done, x.kind, now(), now()
    from (values (0, 20, 10, true, 'warmup'), (1, 60, 5, true, 'working'), (2, 60, 8, true, 'working'), (3, 90, 1, false, 'working')) x(i, kg, reps, done, kind);

  set local role authenticated;

  -- The tables and the inner functions are closed.
  perform pg_temp.act_as('user_soc_ann');
  foreach stmt in array array[
    'select * from workout_likes', 'select * from workout_comments', 'insert into workout_comments (id, workout_id, user_id, body) values (gen_random_uuid(), gen_random_uuid(), ''user_soc_ann'', ''x'')',
    'select * from comment_likes', 'select * from profile_media', 'select social_photo(''user_soc_ben'')', 'select * from media_files(''user_soc_ben'')', 'select * from comment_ids', 'select * from workout_comments_off', 'select * from comments_seen(''user_soc_ben'', gen_random_uuid())', 'select comments_note(''user_soc_ben'', ''user_soc_ann'', gen_random_uuid(), false, true)', 'select * from social_comment_counts(''user_soc_ben'', ''{}'')', 'insert into workout_likes values (gen_random_uuid(), ''user_soc_ann'')', 'select * from follows', 'select * from blocks', 'select * from person_reports', 'select * from social_settings',
    'insert into follows (from_user, to_user, status) values (''user_soc_ann'', ''user_soc_ben'', ''active'')',
    'select social_card(''user_soc_ann'', ''user_soc_ben'')', 'select social_user(''zz_soc_ben'')', 'select social_viewer(''a'', ''b'')', 'select social_viewer_of(''a'', ''b'')',
    'select social_state(''a'', ''b'')', 'select * from social_logs(''user_soc_ben'', ''user_soc_ben'')',
    'select social_workout_rows(''user_soc_ben'', ''user_soc_ben'', null, null, null, 1, true)', 'select social_blocked(''a'', ''b'')', 'select social_on(''user_soc_ben'')'
  ] loop
    refused := false;
    begin execute stmt; exception when insufficient_privilege then refused := true; end;
    if not refused then raise exception 'should be refused: %', stmt; end if;
  end loop;
  select count(*) into n from workout_logs where user_id = 'user_soc_ben';
  perform pg_temp.want('ben''s rows read straight from the table', n::text, '0');

  -- Finding.
  perform pg_temp.want('search by last name', jsonb_array_length(social_search('soctest'))::text, '2');
  perform pg_temp.want('search by @', social_search('@zz_soc_be') -> 0 ->> 'handle', 'zz_soc_ben');
  perform pg_temp.want('wildcards are plain letters', jsonb_array_length(social_search('%%'))::text, '0');
  perform pg_temp.want('one letter', social_search('z')::text, '[]');
  if social_search('soctest')::text like '%user_soc%' then raise exception 'search shows an account id'; end if;

  -- Before asking: Ben's header only. Cleo is public, but her sections are for followers.
  perform pg_temp.want('ben bio', social_person('zz_soc_ben') ->> 'bio', 'hi from ben');
  perform pg_temp.want('ben goal', social_person('zz_soc_ben') ->> 'goal', null);
  perform pg_temp.want('ben count', social_person('zz_soc_ben') ->> 'workouts', null);
  perform pg_temp.want('ben workouts', social_workouts('zz_soc_ben')::text, '[]');
  perform pg_temp.want('ben''s one workout', social_workout(w_new)::text, null);
  perform pg_temp.want('feed before following', social_feed()::text, '[]');

  -- Asking. Twice is once.
  perform pg_temp.want('ask', social_follow('@ZZ_soc_ben'), 'requested');
  perform pg_temp.want('ask again', social_follow('zz_soc_ben'), 'requested');
  perform pg_temp.want('follow myself', social_follow('zz_soc_ann'), 'gone');
  perform pg_temp.want('follow nobody', social_follow('zz_soc_nobody'), 'gone');
  perform pg_temp.want('still nothing', social_workouts('zz_soc_ben')::text, '[]');
  if social_answer('zz_soc_ben', true) then raise exception 'ann accepted her own request'; end if;

  -- Ben says no: Ann still reads "requested", and asking again reaches nobody for a week.
  perform pg_temp.act_as('user_soc_ben');
  perform pg_temp.want('ben sees the request', social_list('requests') -> 0 ->> 'handle', 'zz_soc_ann');
  select count(*) into n from inbox_items where kind = 'follow_request' and deleted_at is null;
  perform pg_temp.want('notes to ben', n::text, '1');
  if not social_answer('zz_soc_ann', false) or social_answer('zz_soc_ann', true) then raise exception 'answering went wrong'; end if;
  perform pg_temp.want('ben after no', social_person('zz_soc_ann') ->> 'theirs', 'none');
  perform pg_temp.act_as('user_soc_ann');
  perform pg_temp.want('ann after a no', social_person('zz_soc_ben') ->> 'mine', 'requested');
  perform pg_temp.want('ask in the week', social_follow('zz_soc_ben'), 'requested');
  if not social_unfollow('zz_soc_ben') then raise exception 'could not take it back'; end if;
  perform pg_temp.want('taken back', social_person('zz_soc_ben') ->> 'mine', 'none');
  perform pg_temp.want('ask after taking back', social_follow('zz_soc_ben'), 'requested');
  perform pg_temp.act_as('user_soc_ben');
  perform pg_temp.want('ben left alone', social_me() ->> 'requests', '0');
  reset role;
  update follows set answered_at = now() - interval '8 days', created_at = now() - interval '9 days' where from_user = 'user_soc_ann';
  set local role authenticated;
  perform pg_temp.act_as('user_soc_ann');
  perform pg_temp.want('a week later it is open again', social_person('zz_soc_ben') ->> 'mine', 'none');
  perform pg_temp.want('ask a week later', social_follow('zz_soc_ben'), 'requested');

  -- Ben says yes. One way only, from the day he switched it on, never notes.
  perform pg_temp.act_as('user_soc_ben');
  if not social_answer('zz_soc_ann', true) then raise exception 'ben could not accept'; end if;
  perform pg_temp.want('ben does not follow back', social_person('zz_soc_ann') ->> 'mine', 'none');
  perform pg_temp.act_as('user_soc_ann');
  perform pg_temp.want('following', social_person('zz_soc_ben') ->> 'mine', 'following');
  perform pg_temp.want('goal', social_person('zz_soc_ben') ->> 'goal', 'strength');
  perform pg_temp.want('count', social_person('zz_soc_ben') ->> 'workouts', '1');
  perform pg_temp.want('one workout', jsonb_array_length(social_workouts('zz_soc_ben'))::text, '1');
  perform pg_temp.want('the new one', social_workouts() -> 0 ->> 'name', 'New');
  perform pg_temp.want('sets without warm-ups or open ones', social_workouts() -> 0 -> 'exercises' -> 0 ->> 'sets', '2');
  perform pg_temp.want('best reps', social_workouts() -> 0 -> 'exercises' -> 0 ->> 'reps', '8');
  if social_workouts()::text ~ 'secret|user_soc' then raise exception 'a workout shows too much'; end if;
  perform pg_temp.want('older page', social_workouts(null, now() - interval '3 days')::text, '[]');

  -- The feed and one workout: same rules, every set but warm-ups and open ones.
  perform pg_temp.want('feed', social_feed() -> 0 ->> 'name', 'New');
  perform pg_temp.want('feed has no sets', (social_feed() -> 0 -> 'exercises' -> 0 ? 'list')::text, 'false');
  perform pg_temp.want('every set', social_workout(w_new) -> 'exercises' -> 0 ->> 'list', '[{"kind": "working", "reps": 5, "weight": 60}, {"kind": "working", "reps": 8, "weight": 60}]');
  if social_workout(w_new)::text ~ 'secret|user_soc' then raise exception 'one workout shows too much'; end if;
  -- Saving it: what it is made of, never notes or effort. Not on the feed.
  perform pg_temp.want('what a routine needs', (select string_agg(k, ',' order by k) from jsonb_object_keys(social_workout(w_new) -> 'exercises' -> 0 -> 'plan') k), 'category,compound,equipment,muscle,pattern,ref,rest,superset,warmups');
  perform pg_temp.want('warm-ups counted', social_workout(w_new) -> 'exercises' -> 0 -> 'plan' ->> 'warmups', '1');
  perform pg_temp.want('feed has no plan', (social_feed() -> 0 -> 'exercises' -> 0 ? 'plan' or social_feed() -> 0 ? 'origin')::text, 'false');
  perform pg_temp.want('its own origin', social_workout(w_new) ->> 'origin', w_new::text);
  perform pg_temp.want('credit', social_credits(array[w_new, gen_random_uuid()]) -> 0 ->> 'handle', 'zz_soc_ben');
  if social_credits(array[w_new])::text ~ 'user_soc' then raise exception 'a credit shows too much'; end if;
  perform pg_temp.act_as('user_soc_ben');
  perform pg_temp.want('no credit for my own', social_credits(array[w_new])::text, '[]');
  perform pg_temp.act_as('user_soc_cleo');
  perform pg_temp.want('no credit for who may not see it', social_credits(array[w_new])::text, '[]');
  reset role;
  update workout_logs set audience = 'only_me' where id = w_new;
  set local role authenticated;
  perform pg_temp.act_as('user_soc_ann');
  perform pg_temp.want('hidden later: the name goes', social_credits(array[w_new])::text, '[]');
  reset role;
  update workout_logs set audience = null where id = w_new;
  -- Trained from a routine he saved from someone Ann can't see: it reads as his own, and she never learns there was another.
  insert into workout_logs (id, user_id, name, started_at, ended_at, duration_seconds, total_volume, created_at, updated_at)
    values ('00000000-0000-4000-8000-0000000000bb', 'user_soc_cleo', 'First', now(), now(), 60, 1, now(), now());
  insert into user_templates (id, user_id, name, source_workout_id) values ('00000000-0000-4000-8000-0000000000aa', 'user_soc_ben', 'Saved', '00000000-0000-4000-8000-0000000000bb');
  update workout_logs set audience = 'only_me' where id = '00000000-0000-4000-8000-0000000000bb';
  update workout_logs set template_id = '00000000-0000-4000-8000-0000000000aa' where id = w_new;
  set local role authenticated;
  perform pg_temp.want('a copy of a hidden one', social_workout(w_new) ->> 'origin', w_new::text);
  reset role;
  -- One Ann may see (her own is enough): then that is the origin.
  update workout_logs set user_id = 'user_soc_ann', template_id = null, audience = null where id = '00000000-0000-4000-8000-0000000000bb';
  set local role authenticated;
  perform pg_temp.want('a copy of a copy', social_workout(w_new) ->> 'origin', '00000000-0000-4000-8000-0000000000bb');
  reset role;
  update workout_logs set template_id = null where id = w_new;
  delete from workout_logs where id = '00000000-0000-4000-8000-0000000000bb';
  set local role authenticated;
  perform pg_temp.want('from before he shared', social_workout(w_old)::text, null);
  perform pg_temp.want('still running', social_workout(w_open)::text, null);
  perform pg_temp.want('no such workout', social_workout(gen_random_uuid())::text, null);

  -- One workout hidden, or shared while the rest is not. An unknown word is nobody.
  reset role;
  foreach u in array array['only_me', 'someone_new'] loop
    update workout_logs set audience = u where id = w_new;
    set local role authenticated;
    perform pg_temp.want('hidden from the list: ' || u, social_workouts('zz_soc_ben')::text, '[]');
    perform pg_temp.want('hidden from the feed: ' || u, social_feed()::text, '[]');
    perform pg_temp.want('hidden page: ' || u, social_workout(w_new)::text, null);
    perform pg_temp.want('not counted: ' || u, social_person('zz_soc_ben') ->> 'workouts', '0');
    reset role;
  end loop;
  update workout_logs set audience = 'followers' where id = w_new;
  update profiles set visibility = '{"workouts":"only_me"}' where user_id = 'user_soc_ben';
  set local role authenticated;
  perform pg_temp.want('one shared, the rest not', social_feed() -> 0 ->> 'name', 'New');
  perform pg_temp.want('and counted', social_person('zz_soc_ben') ->> 'workouts', '1');
  perform pg_temp.act_as('user_soc_cleo');
  perform pg_temp.want('not for someone who doesn''t follow', social_workout(w_new)::text, null);
  reset role;
  -- Private account, one workout for everyone: the stricter wins.
  update workout_logs set audience = 'everyone' where id = w_new;
  set local role authenticated;
  perform pg_temp.want('private account caps it', social_workout(w_new)::text, null);
  reset role;
  update workout_logs set audience = null where id = w_new;
  update profiles set visibility = '{}' where user_id = 'user_soc_ben';

  -- Two at the same moment, and one from a phone whose clock is ahead.
  insert into workout_logs (id, user_id, name, started_at, ended_at, duration_seconds, total_volume, created_at, updated_at)
    select x.id, 'user_soc_ben', x.name, x.at, x.at + interval '1 hour', 3600, 1, now(), now()
    from (values (w_twin, 'Twin', (select started_at from workout_logs where id = w_new)), (w_ahead, 'Ahead', now() + interval '3 days')) x(id, name, at);
  set local role authenticated;
  perform pg_temp.act_as('user_soc_ann');
  perform pg_temp.want('ahead counts as now', ((social_feed() -> 0 ->> 'started_at')::timestamptz <= now())::text, 'true');
  declare
    page jsonb;
    seen text[] := '{}';
    last jsonb;
  begin
    loop
      page := social_feed(null, (last ->> 'started_at')::timestamptz, (last ->> 'id')::uuid, 1);
      exit when page = '[]' or array_length(seen, 1) > 5;
      last := page -> 0;
      seen := seen || (last ->> 'name');
    end loop;
    perform pg_temp.want('one by one, none skipped or twice', (select string_agg(x, ',' order by x) from unnest(seen) x), 'Ahead,New,Twin');
  end;
  reset role;
  delete from workout_logs where id in (w_twin, w_ahead);
  set local role authenticated;

  select count(*) into n from inbox_items where kind = 'follow_accepted';
  perform pg_temp.want('ann told of the yes', n::text, '1');

  -- Likes: the state wanted, once per person, never my own or one I can't see.
  perform pg_temp.want('like', social_like(w_new, true), 'ok');
  perform pg_temp.want('like twice', social_like(w_new, true), 'ok');
  perform pg_temp.want('counted once', social_feed() -> 0 ->> 'likes', '1');
  perform pg_temp.want('and mine', social_workout(w_new) ->> 'liked', 'true');
  perform pg_temp.want('like a hidden one', social_like(w_old, true), 'gone');
  perform pg_temp.want('like nothing', social_like(gen_random_uuid(), true), 'gone');
  perform pg_temp.want('names are not for the one who liked', social_likers(w_new)::text, '[]');
  perform pg_temp.want('nor the count by id', social_my_counts(array[w_new])::text, '{}');
  perform pg_temp.act_as('user_soc_cleo');
  perform pg_temp.want('like without following', social_like(w_new, true), 'gone');
  perform pg_temp.act_as('user_soc_ben');
  perform pg_temp.want('like my own', social_like(w_new, true), 'gone');
  perform pg_temp.want('my likes', social_my_counts(array[w_new, w_old]) -> w_new::text ->> 'likes', '1');
  perform pg_temp.want('who', social_likers(w_new) -> 0 ->> 'handle', 'zz_soc_ann');
  perform pg_temp.want('note', (select title from inbox_items where kind = 'workout_like' and deleted_at is null), 'Ann Soctest liked New');
  update inbox_items set read_at = now() where kind = 'workout_like';
  reset role;
  -- Zed isn't in Friends (any more): counted, never named.
  insert into workout_likes (workout_id, user_id, created_at) values (w_new, 'user_soc_cleo', now() + interval '1 second'), (w_new, 'user_soc_zed', now() + interval '2 seconds');
  set local role authenticated;
  perform pg_temp.want('one note for all', (select string_agg(title, '|') from inbox_items where kind = 'workout_like'), 'Cleo Soctest and 2 others liked New');
  perform pg_temp.want('not unread again within the hour', (select (read_at is not null)::text from inbox_items where kind = 'workout_like'), 'true');
  -- Hidden: nobody can add one, but taking back always works, and the note follows.
  reset role;
  update workout_logs set audience = 'only_me' where id = w_new;
  delete from workout_likes where user_id in ('user_soc_cleo', 'user_soc_zed');
  set local role authenticated;
  perform pg_temp.want('note corrected', (select title from inbox_items where kind = 'workout_like'), 'Ann Soctest liked New');
  perform pg_temp.act_as('user_soc_ann');
  perform pg_temp.want('take back', social_like(w_new, false), 'ok');
  perform pg_temp.want('not on a hidden one', social_like(w_new, true), 'gone');
  perform pg_temp.act_as('user_soc_ben');
  perform pg_temp.want('note gone', (select count(*)::text from inbox_items where kind = 'workout_like' and deleted_at is null), '0');
  reset role;
  update workout_logs set audience = null where id = w_new;
  update inbox_items set created_at = now() - interval '2 hours' where kind = 'workout_like';
  set local role authenticated;
  perform pg_temp.act_as('user_soc_ann');
  perform social_like(w_new, true);
  perform pg_temp.act_as('user_soc_ben');
  perform pg_temp.want('an hour on it is new', (select count(*)::text from inbox_items where kind = 'workout_like' and deleted_at is null and read_at is null), '1');
  -- A block takes the like with it.
  begin
    perform social_block('zz_soc_ann');
    perform pg_temp.want('blocked: like gone', social_my_counts(array[w_new])::text, '{}');
    raise exception 'undo the block';
  exception when raise_exception then
    if sqlerrm <> 'undo the block' then raise; end if;
  end;

  -- Comments. Ann and Cleo both follow Ben and see his workout.
  reset role;
  insert into follows (from_user, to_user, status) values ('user_soc_cleo', 'user_soc_ben', 'active');
  set local role authenticated;
  declare
    c1 uuid := gen_random_uuid(); r1 uuid := gen_random_uuid(); r2 uuid := gen_random_uuid(); c2 uuid := gen_random_uuid(); c3 uuid := gen_random_uuid(); c4 uuid := gen_random_uuid();
    notes text;
  begin
    perform pg_temp.act_as('user_soc_ann');
    perform pg_temp.want('comment', comments_add(c1, w_new, E'  Nice\n\n\n\nsquat  '), 'ok');
    perform pg_temp.want('sent twice is one', comments_add(c1, w_new, 'Nice squat'), 'had');
    perform pg_temp.want('trimmed', comments_list(w_new) -> 'items' -> 0 ->> 'text', E'Nice\n\nsquat');
    perform pg_temp.want('on the card', social_feed() -> 0 ->> 'comments', '1');
    perform pg_temp.want('empty', comments_add(gen_random_uuid(), w_new, E' \n '), 'invalid');
    perform pg_temp.want('too long', comments_add(gen_random_uuid(), w_new, repeat('x', 501)), 'invalid');
    perform pg_temp.want('on a hidden one', comments_add(gen_random_uuid(), w_old, 'x'), 'gone');
    perform pg_temp.want('list of a hidden one', comments_list(w_old)::text, null);
    perform pg_temp.want('answer to nothing', comments_add(gen_random_uuid(), w_new, 'x', gen_random_uuid()), 'reply_gone');
    if comments_list(w_new)::text like '%user_soc%' then raise exception 'comments show an account id'; end if;

    -- Cleo answers Ann, Ben answers Cleo: one thread, and each note goes to the one who was answered.
    perform pg_temp.act_as('user_soc_cleo');
    perform pg_temp.want('someone else''s id', comments_add(c1, w_new, 'x'), 'invalid');
    perform pg_temp.want('reply', comments_add(r1, w_new, 'Agreed', c1), 'ok');
    perform pg_temp.want('like a comment', comments_like(c1, true), 'ok');
    perform pg_temp.want('not my own', comments_like(r1, true), 'gone');
    perform pg_temp.act_as('user_soc_ben');
    perform pg_temp.want('reply to a reply', comments_add(r2, w_new, 'Thanks', r1), 'ok');
    perform pg_temp.want('same thread', comments_list(w_new) -> 'items' -> 2 ->> 'thread', c1::text);
    perform pg_temp.want('liked once', comments_list(w_new) -> 'items' -> 0 ->> 'likes', '1');
    perform pg_temp.want('my own older one is there for me', (comments_list(w_old) is not null)::text, 'true');
    perform pg_temp.want('my counts', social_my_counts(array[w_new]) -> w_new::text ->> 'comments', '3');
    select string_agg(title || ' ' || body, '|' order by title) into notes from inbox_items where kind in ('workout_comment', 'comment_reply');
    perform pg_temp.want('notes to ben', notes, E'Ann Soctest commented on New “Nice\n\nsquat”|Cleo Soctest commented on New “Agreed”');
    perform pg_temp.act_as('user_soc_cleo');
    perform pg_temp.want('note to cleo', (select title from inbox_items where kind = 'comment_reply'), 'Ben Soctest replied to you');
    perform pg_temp.act_as('user_soc_ann');
    perform pg_temp.want('note to ann', (select title from inbox_items where kind = 'comment_reply'), 'Cleo Soctest replied to you');

    -- A deleted workout takes the notes along.
    reset role;
    begin
      update workout_logs set deleted_at = now() where id = w_new;
      perform pg_temp.want('no notes to a deleted workout', (select count(*)::text from inbox_items where deleted_at is null and data ->> 'workout' = w_new::text), '0');
      perform pg_temp.want('nor comments', (select count(*)::text from workout_comments where workout_id = w_new), '0');
      raise exception 'undo the delete';
    exception when raise_exception then
      if sqlerrm <> 'undo the delete' then raise; end if;
    end;
    set local role authenticated;

    -- Several are one note, counted since the last look.
    perform comments_add(c2, w_new, 'Second');
    perform pg_temp.act_as('user_soc_ben');
    perform pg_temp.want('two in one note', (select title from inbox_items where kind = 'workout_comment' and title like 'Ann%'), 'Ann Soctest wrote 2 comments on New');
    update inbox_items set read_at = clock_timestamp() where kind = 'workout_comment';
    perform pg_temp.act_as('user_soc_ann');
    perform comments_add(c3, w_new, 'Third');
    perform pg_temp.act_as('user_soc_ben');
    perform pg_temp.want('unread again, only the new one', (select title || (read_at is null)::text from inbox_items where kind = 'workout_comment' and title like 'Ann%'), 'Ann Soctest commented on Newtrue');

    -- Deleting: Ann can't touch Cleo's, Ben can under his own workout. The words leave the inbox too.
    perform pg_temp.act_as('user_soc_ann');
    perform comments_delete(r1);
    perform pg_temp.want('not hers to delete', jsonb_array_length(comments_list(w_new) -> 'items')::text, '5');
    perform comments_delete(c3);
    perform comments_delete(c1);
    perform pg_temp.want('a deleted one stays deleted', comments_add(c1, w_new, 'Nice'), 'had');
    perform pg_temp.want('answers stay', comments_list(w_new) -> 'items' -> 0 ->> 'text', 'Agreed');
    perform pg_temp.want('and know their thread', comments_list(w_new) -> 'items' -> 0 ->> 'thread', c1::text);
    perform pg_temp.act_as('user_soc_ben');
    perform pg_temp.want('words gone from the note', (select body from inbox_items where kind = 'workout_comment' and title like 'Ann%'), '“Second”');
    perform comments_delete(c2);
    perform pg_temp.want('note gone', (select count(*)::text from inbox_items where kind = 'workout_comment' and title like 'Ann%' and deleted_at is null), '0');

    -- Off hides, on brings back. One workout, or all.
    perform comments_set(w_new, false);
    perform pg_temp.want('off for ben', comments_list(w_new) ->> 'open', 'false');
    perform pg_temp.act_as('user_soc_ann');
    perform pg_temp.want('off: nothing shown', comments_list(w_new) ->> 'items', '[]');
    perform pg_temp.want('off: no number', social_feed() -> 0 ->> 'comments', null);
    perform pg_temp.want('off: no writing', comments_add(gen_random_uuid(), w_new, 'x'), 'off');
    perform pg_temp.want('ann can''t switch ben''s', comments_set(w_new, true)::text, 'false');
    perform pg_temp.act_as('user_soc_ben');
    perform comments_set(w_new, true); perform comments_set(null, false);
    perform pg_temp.want('all off', comments_list(w_new) ->> 'all_off', 'true');
    perform comments_set(null, true);
    perform pg_temp.want('back', jsonb_array_length(comments_list(w_new) -> 'items')::text, '2');

    -- A report hides it for the one who reported, and nobody else.
    perform pg_temp.act_as('user_soc_ann');
    perform pg_temp.want('report', comments_report(r1, 'spam')::text, 'true');
    perform pg_temp.want('and the person too', social_report('zz_soc_cleo', 'spam')::text, 'true');
    perform pg_temp.want('hidden for ann', jsonb_array_length(comments_list(w_new) -> 'items')::text, '1');
    perform pg_temp.want('and not counted', social_feed() -> 0 ->> 'comments', '1');
    perform pg_temp.want('report a hidden one', comments_report(gen_random_uuid(), 'spam')::text, 'false');
    perform pg_temp.act_as('user_soc_ben');
    perform pg_temp.want('still there for ben', jsonb_array_length(comments_list(w_new) -> 'items')::text, '2');
    perform pg_temp.want('export', jsonb_array_length(comments_export() -> 'received')::text, '1');
    reset role;
    perform pg_temp.want('the words are kept with the report', (select quote from person_reports where comment_id = r1), 'Agreed');
    -- Only the owner and staff read reports and take a reported comment away.
    set local role authenticated;
    perform pg_temp.want('not for just anyone', coalesce(comments_reports('user_soc_cleo')::text, '') || comments_remove_reported((select gen_random_uuid()))::text, 'false');
    reset role;
    begin
      insert into account_access (user_id, tier, status) values ('user_soc_dan', 'staff', 'active') on conflict (user_id) do update set tier = 'staff', status = 'active';
      set local role authenticated;
      perform pg_temp.act_as('user_soc_dan');
      perform pg_temp.want('staff read it', comments_reports('user_soc_cleo') -> 0 ->> 'quote', 'Agreed');
      perform pg_temp.want('staff remove it', comments_remove_reported((comments_reports('user_soc_cleo') -> 0 ->> 'id')::uuid)::text, 'true');
      perform pg_temp.want('gone', comments_reports('user_soc_cleo') -> 0 ->> 'there', 'false');
      raise exception 'undo the staff';
    exception when raise_exception then
      if sqlerrm <> 'undo the staff' then raise; end if;
    end;
    reset role;
    perform pg_temp.want('two reports', (select count(*)::text from person_reports where reported = 'user_soc_cleo'), '2');
    delete from person_reports where reported = 'user_soc_cleo';
    set local role authenticated;

    -- Ann blocks Cleo: under Ben's workout neither sees the other, Ben sees both.
    perform pg_temp.act_as('user_soc_ann');
    perform comments_add(c4, w_new, 'Hello');
    begin
      perform social_block('zz_soc_cleo');
      perform pg_temp.want('blocker', (select string_agg(x ->> 'text', ',') from jsonb_array_elements(comments_list(w_new) -> 'items') x), 'Thanks,Hello');
      perform pg_temp.want('note about her put away', (select count(*)::text from inbox_items where kind = 'comment_reply' and deleted_at is null), '0');
      perform pg_temp.act_as('user_soc_cleo');
      perform pg_temp.want('blocked', (select string_agg(x ->> 'text', ',') from jsonb_array_elements(comments_list(w_new) -> 'items') x), 'Agreed,Thanks');
      perform pg_temp.want('blocked: no reply', comments_add(gen_random_uuid(), w_new, 'x', c4), 'reply_gone');
      perform pg_temp.want('blocked: no like', comments_like(c4, true), 'gone');
      perform pg_temp.want('blocked: no report', comments_report(c4, 'spam')::text, 'false');
      perform pg_temp.act_as('user_soc_ben');
      perform pg_temp.want('ben sees all', jsonb_array_length(comments_list(w_new) -> 'items')::text, '3');
      -- Ben blocks Cleo: what she wrote under his workout goes for everyone.
      perform social_block('zz_soc_cleo');
      perform pg_temp.want('cleo''s gone', (select string_agg(x ->> 'text', ',') from jsonb_array_elements(comments_list(w_new) -> 'items') x), 'Thanks,Hello');
      raise exception 'undo the block';
    exception when raise_exception then
      if sqlerrm <> 'undo the block' then raise; end if;
    end;

    -- Not faster than a person writes.
    perform pg_temp.act_as('user_soc_ann');
    for n in 1..26 loop perform comments_add(gen_random_uuid(), w_new, 'x' || n); end loop;
    perform pg_temp.want('31st in an hour', comments_add(gen_random_uuid(), w_new, 'x'), 'limit');

    -- A deleted account takes its words along; an answer to it stays without the id.
    reset role;
    begin
      perform purge_user_rows('user_soc_cleo');
      perform pg_temp.want('cleo''s words', (select count(*)::text from workout_comments where user_id = 'user_soc_cleo' or reply_to = 'user_soc_cleo'), '0');
      perform pg_temp.want('ben''s answer to her', (select count(*)::text from workout_comments where id = r2), '1');
      raise exception 'undo the deletion';
    exception when raise_exception then
      if sqlerrm <> 'undo the deletion' then raise; end if;
    end;
    delete from workout_comments where workout_id = w_new;
    delete from inbox_items where kind in ('workout_comment', 'comment_reply') and user_id like 'user_soc%';
    delete from follows where from_user = 'user_soc_cleo' and to_user = 'user_soc_ben';
    set local role authenticated;
    perform pg_temp.act_as('user_soc_ann');
    perform pg_temp.want('comments signed in, none left', comments_list(w_new) ->> 'items', '[]');
  end;

  -- Photos. Ben's loads for Ann until he blocks her or staff take it down; Dan isn't in Friends and gets nothing.
  declare
    m1 uuid := gen_random_uuid(); m2 uuid := gen_random_uuid();
  begin
    perform pg_temp.act_as('user_soc_ben');
    perform pg_temp.want('nothing uploaded yet', media_set('avatar', m1)::text, null);
    insert into storage.objects (bucket_id, name, owner_id) values ('profile-media', m1 || '.jpg', 'user_soc_ben');
    perform pg_temp.want('photo set', media_set('avatar', m1)::text, '[]');
    perform pg_temp.want('one file, one use', media_set('banner', m1)::text, null);
    refused := false;
    begin insert into storage.objects (bucket_id, name, owner_id) values ('profile-media', 'user_soc_ben/x.jpg', 'user_soc_ben');
    exception when insufficient_privilege then refused := true; end;
    if not refused then raise exception 'a file name can say anything'; end if;

    perform pg_temp.act_as('user_soc_ann');
    perform pg_temp.want('ann is told which', social_person('zz_soc_ben') ->> 'photo', m1::text);
    perform pg_temp.want('on the card', social_feed() -> 0 ->> 'photo', m1::text);
    perform pg_temp.want('ann lists nothing', (select count(*)::text from storage.objects where bucket_id = 'profile-media'), '0');
    perform set_config('storage.operation', 'storage.object.sign_many', true);
    perform pg_temp.want('ann makes no links', (select count(*)::text from storage.objects where bucket_id = 'profile-media'), '0');
    perform set_config('storage.operation', 'storage.object.get_authenticated', true);
    perform pg_temp.want('ann loads it', (select count(*)::text from storage.objects where name = m1 || '.jpg'), '1');
    perform pg_temp.want('not hers to use', media_set('avatar', m1)::text, null);
    perform pg_temp.want('staff only', coalesce(media_of('user_soc_ben')::text, '') || media_take_down('user_soc_ben', 'avatar')::text, 'false');
    perform pg_temp.act_as(null);
    perform pg_temp.want('signed out loads nothing', (select count(*)::text from storage.objects where bucket_id = 'profile-media'), '0');

    perform pg_temp.act_as('user_soc_ben');
    insert into storage.objects (bucket_id, name, owner_id) values ('profile-media', m2 || '.jpg', 'user_soc_ben');
    perform pg_temp.want('the replaced one is to be removed', media_set('avatar', m2)::text, format('["%s.jpg"]', m1));
    perform pg_temp.act_as('user_soc_ann');
    perform pg_temp.want('the old one is closed', (select count(*)::text from storage.objects where name = m1 || '.jpg'), '0');
    begin
      perform pg_temp.act_as('user_soc_ben');
      perform social_block('zz_soc_ann');
      perform pg_temp.act_as('user_soc_ann');
      perform pg_temp.want('blocked: closed', (select count(*)::text from storage.objects where bucket_id = 'profile-media'), '0');
      raise exception 'undo the block';
    exception when raise_exception then
      if sqlerrm <> 'undo the block' then raise; end if;
    end;
    begin
      perform pg_temp.act_as('user_soc_ben');
      perform social_set(false);
      perform pg_temp.act_as('user_soc_ann');
      perform pg_temp.want('friends off: closed', (select count(*)::text from storage.objects where bucket_id = 'profile-media'), '0');
      raise exception 'undo the switch';
    exception when raise_exception then
      if sqlerrm <> 'undo the switch' then raise; end if;
    end;
    reset role;
    insert into account_access (user_id, tier, status) values ('user_soc_dan', 'staff', 'active') on conflict (user_id) do update set tier = 'staff', status = 'active';
    set local role authenticated;
    perform pg_temp.act_as('user_soc_dan');
    perform pg_temp.want('staff see it', media_of('user_soc_ben') ->> 'avatar', m2::text);
    perform pg_temp.want('taken down', media_take_down('user_soc_ben', 'avatar')::text, 'true');
    perform pg_temp.act_as('user_soc_ben');
    perform pg_temp.want('gone for him too', media_mine() ->> 'avatar', null);
    perform pg_temp.want('and remembered', media_mine() ->> 'known', '["avatar"]');
    perform pg_temp.want('and he is told', (select count(*)::text from inbox_items where kind = 'photo_removed'), '1');
    for n in 1..10 loop insert into storage.objects (bucket_id, name, owner_id) values ('profile-media', gen_random_uuid() || '.jpg', 'user_soc_ben'); end loop;
    refused := false;
    begin insert into storage.objects (bucket_id, name, owner_id) values ('profile-media', gen_random_uuid() || '.jpg', 'user_soc_ben');
    exception when insufficient_privilege then refused := true; end;
    if not refused then raise exception 'no end to uploads'; end if;
    reset role;
    delete from account_access where user_id = 'user_soc_dan';
    delete from inbox_items where kind = 'photo_removed' and user_id = 'user_soc_ben';
    perform set_config('storage.operation', '', true);
    set local role authenticated;
  end;

  -- Ben shares older ones too, then hides workouts altogether.
  perform pg_temp.act_as('user_soc_ben');
  perform social_set(null, null, true);
  perform pg_temp.act_as('user_soc_ann');
  perform pg_temp.want('older ones too', jsonb_array_length(social_workouts('zz_soc_ben'))::text, '2');
  reset role;
  update profiles set visibility = '{"workouts":"only_me","connections":"everyone"}' where user_id = 'user_soc_ben';
  set local role authenticated;
  perform pg_temp.want('hidden workouts', social_workouts('zz_soc_ben')::text, '[]');
  perform pg_temp.want('hidden count', social_person('zz_soc_ben') ->> 'workouts', null);
  perform pg_temp.want('hidden feed', social_feed()::text, '[]');

  -- Not found by name: only by the exact username. Someone I already follow is in my list anyway.
  perform pg_temp.act_as('user_soc_cleo'); perform social_set(null, false);
  perform pg_temp.act_as('user_soc_ben');
  perform pg_temp.want('by name', social_search('cleo')::text, '[]');
  perform pg_temp.want('exact username', social_search('zz_soc_cleo') -> 0 ->> 'handle', 'zz_soc_cleo');

  -- Cleo is public: following is at once.
  perform pg_temp.want('follow cleo', social_follow('zz_soc_cleo'), 'following');

  -- Ben removes Ann, who is not told.
  if not social_remove_follower('zz_soc_ann') then raise exception 'could not remove'; end if;
  perform pg_temp.act_as('user_soc_ann');
  perform pg_temp.want('removed', social_person('zz_soc_ben') ->> 'mine', 'none');
  select count(*) into n from inbox_items;
  perform pg_temp.want('ann told of the removal', n::text, '1');

  -- Blocking ends both ways and coaching, and hides both from each other.
  perform social_follow('zz_soc_cleo');
  perform pg_temp.act_as('user_soc_cleo');
  perform social_follow('zz_soc_ann');
  reset role;
  perform coach_invite('user_soc_cleo', 'user_soc_ann', 'Cleo');
  set local role authenticated;
  if not social_block('zz_soc_ann') then raise exception 'could not block'; end if;
  perform pg_temp.want('my block stays mine to undo', social_person('zz_soc_ann') ->> 'blocked', 'true');
  perform pg_temp.want('and shows nothing else', social_person('zz_soc_ann') ->> 'bio', null);
  perform pg_temp.want('list of blocked', social_list('blocked') -> 0 ->> 'handle', 'zz_soc_ann');
  perform pg_temp.want('search while blocking', social_search('zz_soc_ann')::text, '[]');
  perform pg_temp.act_as('user_soc_ann');
  perform pg_temp.want('blocked: no page', social_person('zz_soc_cleo')::text, null);
  perform pg_temp.want('blocked: no search', social_search('zz_soc_cleo')::text, '[]');
  perform pg_temp.want('blocked: same words as nobody', social_follow('zz_soc_cleo'), 'gone');
  perform pg_temp.want('blocked: gone from my list', social_list('following')::text, '[]');
  if social_unblock('zz_soc_cleo') then raise exception 'ann undid cleo''s block'; end if;
  if social_report('zz_soc_cleo', 'spam') then raise exception 'reporting shows who blocked me'; end if;
  reset role;
  if exists (select 1 from relationships where 'user_soc_ann' in (from_user, to_user) and status <> 'ended') then raise exception 'coaching survived the block'; end if;
  perform coach_invite('user_soc_ann', 'user_soc_cleo', 'Ann');
  if exists (select 1 from relationships where from_user = 'user_soc_ann') then raise exception 'coaching past a block'; end if;
  if exists (select 1 from inbox_items where user_id = 'user_soc_cleo' and kind = 'coach_invite') then raise exception 'blocked person reached the inbox'; end if;
  set local role authenticated;

  -- Unblocking restores nothing.
  perform pg_temp.act_as('user_soc_cleo');
  if not social_unblock('zz_soc_ann') then raise exception 'could not unblock'; end if;
  perform pg_temp.want('after unblocking', social_person('zz_soc_ann') ->> 'mine', 'none');

  -- Reports: once a day per person, unknown reasons refused.
  if not social_report('zz_soc_ann', 'spam', 'x') or not social_report('zz_soc_ann', 'spam', 'x') then raise exception 'could not report'; end if;
  refused := false;
  begin perform social_report('zz_soc_ben', 'because'); exception when check_violation then refused := true; end;
  if not refused then raise exception 'unknown reason accepted'; end if;

  -- Going public lets in who was waiting. Going private again keeps them.
  perform pg_temp.act_as('user_soc_cleo');
  perform social_follow('zz_soc_ben');
  reset role;
  select count(*) into n from person_reports where reporter = 'user_soc_cleo';
  perform pg_temp.want('reports', n::text, '1');
  update profiles set account_visibility = 'public' where user_id = 'user_soc_ben';
  update profiles set account_visibility = 'private' where user_id = 'user_soc_ben';
  set local role authenticated;
  perform pg_temp.want('let in', social_person('zz_soc_ben') ->> 'mine', 'following');

  -- Switching off hides at once; on again brings the followers back.
  perform pg_temp.act_as('user_soc_ben'); perform social_set(false);
  perform pg_temp.act_as('user_soc_cleo');
  perform pg_temp.want('off is gone', social_person('zz_soc_ben')::text, null);
  perform pg_temp.act_as('user_soc_ben'); perform social_set(true);
  perform pg_temp.act_as('user_soc_cleo');
  perform pg_temp.want('back', social_person('zz_soc_ben') ->> 'mine', 'following');

  -- Signed out.
  perform pg_temp.act_as(null);
  perform pg_temp.want('me signed out', social_me()::text, null);
  perform pg_temp.want('follow signed out', social_follow('zz_soc_ben'), 'off');
  perform pg_temp.want('feed signed out', social_feed()::text, '[]');
  perform pg_temp.want('workout signed out', social_workout(w_new)::text, null);
  perform pg_temp.want('comments signed out', coalesce(comments_list(w_new)::text, '') || comments_add(gen_random_uuid(), w_new, 'x'), 'gone');
  perform pg_temp.want('person signed out', social_person('zz_soc_ben')::text, null);

  reset role;
  -- The daily limit.
  insert into follows (from_user, to_user, status) select 'user_soc_ann', 'user_soc_fill' || g, 'left' from generate_series(1, 50) g;
  perform pg_temp.act_as('user_soc_ann');
  perform pg_temp.want('51st in a day', social_follow('zz_soc_cleo'), 'limit');

  -- Deleting an account takes everything of theirs with it.
  insert into workout_likes (workout_id, user_id) values (w_new, 'user_soc_cleo') on conflict do nothing;
  perform purge_user_rows('user_soc_ben');
  if exists (select 1 from workout_likes where workout_id = w_new) then raise exception 'likes outlived the workout'; end if;
  if exists (select 1 from follows where 'user_soc_ben' in (from_user, to_user)) or exists (select 1 from social_settings where user_id = 'user_soc_ben') then
    raise exception 'something survived the deletion';
  end if;
end;
$test$;
rollback;
select 'ok' as social_access;
