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
  const me = { on, handle: 'sam_lifts', findable: true, share_older: false, comments: true };
  const mia = { handle: 'mia_moves', name: 'Mia Holt', photo: 'aaaaaaaa-0000-4000-8000-000000000003', account: 'private', mine: 'none', theirs: 'requested', blocked: false };
  const leo = { handle: 'leo.lifts', name: 'Leo Brandt', photo: 'aaaaaaaa-0000-4000-8000-000000000001', account: 'public', mine: 'none', theirs: 'none', blocked: false };
  const all = [mia, leo];
  const count = (f) => all.filter(f).length;
  const state = () => ({ ...me, requests: count((p) => p.theirs === 'requested'), followers: count((p) => p.theirs === 'following'), following: count((p) => p.mine === 'following') });
  const lifts = [['Barbell Back Squat', 4, 100, 5], ['Romanian Deadlift', 3, 80, 8], ['Leg Press', 3, 160, 10], ['Leg Curl', 3, 45, 12], ['Leo’s Calf Raise', 4, 60, 12], ['Plank', 2, null, null]];
  const workouts = [['Leg day', 1], ['Leg day', 4]].map(([name, ago], i) => ({ id: `0000000${i}-0000-4000-8000-000000000000`, handle: leo.handle, person: leo.name, photo: leo.photo, name, started_at: day(ago), minutes: 62, volume: 9840, likes: i ? 0 : 3, liked: false, comments: i ? 0 : 2, exercises: lifts.map(([n, sets, weight, reps]) => ({ name: n, sets, weight, reps })) }));
  // Leg Press and Leg Curl as a superset after a warm-up; the calf raise is one Leo made.
  const plans = { 'Barbell Back Squat': { ref: 'x', warmups: 2, rest: 180 }, 'Leg Press': { ref: 'x', rest: 90, superset: 7 }, 'Leg Curl': { ref: 'x', rest: 90, superset: 7 }, 'Leo’s Calf Raise': { ref: null, muscle: 'calves', equipment: 'machine', category: 'strength' } };
  const full = (w) => ({ ...w, origin: w.id, exercises: w.exercises.map((e) => ({ ...e, plan: { ref: 'x', warmups: 0, rest: 120, superset: null, ...plans[e.name] }, list: Array.from({ length: e.sets }, () => ({ kind: 'working', weight: e.weight ?? 0, reps: e.reps ?? 1 })) })) });
  // Under Leo's newest workout, and under every one of mine. Everyone blocked is left out.
  const said = [
    { id: 'c1', thread: null, p: mia, text: 'That last squat set looked heavy. Nice one.', likes: 2, liked: false, ago: 0.05 },
    { id: 'c2', thread: 'c1', p: leo, text: 'It was! Slept nine hours, that was the trick.', likes: 0, liked: false, ago: 0.03 },
  ];
  const off = new Set();
  const under = (id) => said.filter((c) => !c.p?.blocked && (c.w ?? workouts[0].id) === id);
  // Nora asks to coach, and so does Dana.
  const coaches = ['Nora', 'Dana'].map((from_name, i) => ({ id: `c000000${i}-0000-4000-8000-000000000000`, from_name, status: 'pending', scopes: [], answered_at: null }));
  return (fn, args) => {
    if (fn === 'coach_links') return coaches.filter((c) => c.status !== 'ended').map((c) => ({ ...c }));
    if (fn.startsWith('coach_')) {
      const c = coaches.find((x) => x.id === args.p_id && x.status !== 'ended');
      if (!c) return false;
      if (fn === 'coach_set_scope') c.scopes = [...c.scopes.filter((s) => s !== args.p_scope), ...(args.p_on ? [args.p_scope] : [])];
      else if (fn === 'coach_answer' && args.p_accept) {
        if (coaches.some((x) => x.status === 'active')) return false;
        Object.assign(c, { status: 'active', scopes: args.p_scopes, answered_at: day(0) });
      } else Object.assign(c, { status: 'ended', scopes: [] });
      return true;
    }
    if (fn === 'comments_list') {
      const w = workouts.find((x) => x.id === args.p_workout);
      if (w && leo.mine !== 'following') return null;
      const open = me.comments && !off.has(args.p_workout);
      const items = under(args.p_workout).map((c) => ({ id: c.id, thread: c.thread, thread_at: day(said.find((x) => x.id === (c.thread ?? c.id))?.ago ?? c.ago), handle: c.p?.handle ?? me.handle, name: c.p?.name ?? 'Sam', photo: c.p?.photo ?? null, mine: !c.p, text: c.text, at: day(c.ago), likes: c.likes, liked: c.liked }));
      return { workout: w?.name ?? 'My workout', handle: w ? leo.handle : me.handle, person: w ? leo.name : 'Sam', mine: !w, open: w ? true : open, all_off: !w && !me.comments, items: w || open ? items : [] };
    }
    if (fn === 'comments_add') {
      const to = said.find((c) => c.id === args.p_to);
      if (args.p_to && !to) return 'reply_gone';
      if (!said.some((c) => c.id === args.p_id)) said.push({ id: args.p_id, w: args.p_workout, thread: to ? to.thread ?? to.id : null, p: null, text: args.p_text, likes: 0, liked: false, ago: 0 });
      const w = workouts.find((x) => x.id === args.p_workout);
      if (w) w.comments = under(w.id).length;
      return 'ok';
    }
    if (fn === 'comments_like') {
      const c = said.find((x) => x.id === args.p_id);
      if (!c) return 'gone';
      if (c.liked !== args.p_on) c.likes += args.p_on ? 1 : -1;
      c.liked = args.p_on;
      return 'ok';
    }
    if (fn === 'comments_delete' || fn === 'comments_report') return said.splice(said.findIndex((c) => c.id === args.p_id), 1).length === 1;
    if (fn === 'comments_set') {
      if (args.p_workout === null) me.comments = args.p_on;
      else if (args.p_on) off.delete(args.p_workout);
      else off.add(args.p_workout);
      return true;
    }
    if (fn === 'media_mine') return { avatar: null, banner: null };
    if (fn === 'comments_export') return { written: [], received: [] };
    if (fn === 'social_like') {
      const w = workouts.find((x) => x.id === args.p_id);
      if (!w || leo.mine !== 'following') return 'gone';
      if (w.liked !== args.p_on) w.likes += args.p_on ? 1 : -1;
      w.liked = args.p_on;
      return 'ok';
    }
    if (fn === 'social_my_counts') return {};
    if (fn === 'social_credits') return leo.blocked ? [] : workouts.filter((w) => args.p_ids.includes(w.id)).map((w) => ({ id: w.id, handle: leo.handle, name: leo.name }));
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
    if (fn === 'social_person') return { ...p, banner: p === leo ? 'aaaaaaaa-0000-4000-8000-000000000002' : null, bio: p === leo ? 'Legs twice a week, always.' : '', goal: open ? 'gain_strength' : null, workouts: open ? 2 : null, followers: open ? 12 : null, following: open ? 9 : null };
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
