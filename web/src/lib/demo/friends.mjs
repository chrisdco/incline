/**
 * The other side of Friends without a server: Mia (private, asks to follow)
 * and Leo (public). For the web's demo mode and the app's walk (scripts/walk),
 * which runs it inside the page, so it uses nothing from outside itself. Only
 * canned answers: the real rules are in supabase/social.sql and are checked by
 * supabase/tests/social-access.sql.
 *
 * @param {boolean} on Friends already switched on
 * @returns {(fn: string, args: Record<string, any>) => unknown}
 */
export function fakeFriends(on) {
  const day = (n) => new Date(Date.now() - n * 86_400_000).toISOString();
  const me = { on, handle: 'sam_lifts', findable: true, share_older: false };
  const mia = { handle: 'mia_moves', name: 'Mia Holt', account: 'private', mine: 'none', theirs: 'requested', blocked: false };
  const leo = { handle: 'leo.lifts', name: 'Leo Brandt', account: 'public', mine: 'none', theirs: 'none', blocked: false };
  const all = [mia, leo];
  const count = (f) => all.filter(f).length;
  const state = () => ({ ...me, requests: count((p) => p.theirs === 'requested'), followers: count((p) => p.theirs === 'following'), following: count((p) => p.mine === 'following') });
  const lifts = [['Barbell Back Squat', 4, 100, 5], ['Romanian Deadlift', 3, 80, 8], ['Leg Press', 3, 160, 10], ['Leg Curl', 3, 45, 12], ['Standing Calf Raise', 4, 60, 12], ['Plank', 2, null, null]];
  const workouts = [['Leg day', 1], ['Leg day', 4]].map(([name, ago], i) => ({ id: `0000000${i}-0000-4000-8000-000000000000`, handle: leo.handle, person: leo.name, name, started_at: day(ago), minutes: 62, volume: 9840, likes: i ? 0 : 3, liked: false, exercises: lifts.map(([n, sets, weight, reps]) => ({ name: n, sets, weight, reps })) }));
  const full = (w) => ({ ...w, exercises: w.exercises.map((e) => ({ ...e, list: Array.from({ length: e.sets }, () => ({ kind: 'working', weight: e.weight ?? 0, reps: e.reps ?? 1 })) })) });
  return (fn, args) => {
    if (fn === 'social_like') {
      const w = workouts.find((x) => x.id === args.p_id);
      if (!w || leo.mine !== 'following') return 'gone';
      if (w.liked !== args.p_on) w.likes += args.p_on ? 1 : -1;
      w.liked = args.p_on;
      return 'ok';
    }
    if (fn === 'social_my_likes') return {};
    if (fn === 'social_likers') return all;
    if (fn === 'social_feed' && !args.p_handle) return leo.mine === 'following' ? workouts : [];
    if (fn === 'social_workout') return leo.mine === 'following' ? workouts.filter((w) => w.id === args.p_id).map(full)[0] ?? null : null;
    const p = all.find((x) => x.handle === args.p_handle);
    if (fn === 'social_me') return state();
    if (fn === 'social_set') {
      if (args.p_on !== null) me.on = args.p_on;
      if (args.p_findable !== null) me.findable = args.p_findable;
      if (args.p_share_older !== null) me.share_older = args.p_share_older;
      return state();
    }
    if (fn === 'social_search') return all.filter((x) => `${x.name} ${x.handle}`.toLowerCase().includes(args.p_q.toLowerCase()));
    if (fn === 'social_list' && args.p_kind === 'blocked') return all.filter((x) => x.blocked);
    if (fn === 'social_list') return all.filter((x) => (args.p_kind === 'requests' ? x.theirs === 'requested' : args.p_kind === 'followers' ? x.theirs === 'following' : x.mine === 'following'));
    if (!p) return null;
    const open = p.mine === 'following';
    if (fn === 'social_person') return { ...p, bio: p === leo ? 'Legs twice a week, always.' : '', goal: open ? 'gain_strength' : null, workouts: open ? 2 : null, followers: open ? 12 : null, following: open ? 9 : null };
    if (fn === 'social_workouts' || fn === 'social_feed') return open ? workouts : [];
    if (fn === 'social_follow') return (p.mine = p.account === 'public' ? 'following' : 'requested');
    if (fn === 'social_answer') p.theirs = args.p_accept ? 'following' : 'none';
    if (fn === 'social_unfollow') p.mine = 'none';
    if (fn === 'social_remove_follower') p.theirs = 'none';
    if (fn === 'social_block') Object.assign(p, { blocked: true, mine: 'none', theirs: 'none' });
    if (fn === 'social_unblock') p.blocked = false;
    return true;
  };
}
