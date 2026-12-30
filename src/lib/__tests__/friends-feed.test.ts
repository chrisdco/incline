import { beforeEach, describe, expect, it, vi } from 'vitest';

import { audienceChoice, feedStillKept, mergeFeed, whoSees, type WorkoutAudience } from '@/contracts/social/feed';
import { parseSharedWorkouts, parseSocialMe, routeWorkoutId, type SharedWorkout, type SocialMe } from '@/contracts/social/people';
import { useFriends } from '@/store/friends-store';

vi.mock('@/db/kv', () => ({ kvStorage: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } }));

const at = (n: number) => n;
const merge = (mine: number[], mineMore: boolean, theirs: number[], theirsMore: boolean) => {
  const { items, load } = mergeFeed({ items: mine, more: mineMore }, { items: theirs, more: theirsMore }, at, at);
  return { order: items.map((x) => (x.from === 'mine' ? `me${x.item}` : `${x.item}`)).join(' '), load };
};

describe('friends feed: two lists as one', () => {
  it('goes by when a workout started', () => {
    expect(merge([9, 5], false, [8, 2], false)).toEqual({ order: 'me9 8 me5 2', load: { mine: false, theirs: false } });
  });
  it('stops where the list with more to load stops, so nothing appears above where you scrolled', () => {
    expect(merge([9, 5], true, [8, 2], false)).toEqual({ order: 'me9 8 me5', load: { mine: true, theirs: false } });
    expect(merge([9, 5], true, [8, 7], true)).toEqual({ order: 'me9 8 7', load: { mine: false, theirs: true } });
  });
  it('shows all of mine when their older ones cannot be read', () => {
    // friends-feed.tsx passes `more: false` for a list that is stuck.
    expect(merge([9, 5, 1], false, [8, 7], false).order).toBe('me9 8 7 me5 me1');
  });
  it('shows mine while the friends are still on their way', () => {
    expect(merge([9, 5], false, [], false).order).toBe('me9 me5');
    expect(merge([9, 5], false, [], true)).toEqual({ order: 'me9 me5', load: { mine: false, theirs: true } });
  });
});

describe('friends feed: who sees one workout', () => {
  const base: WorkoutAudience = { account: 'private', section: 'followers', item: null, startedAt: 100, since: 50, shareOlder: false };
  const says = (w: Partial<WorkoutAudience>) => whoSees({ ...base, ...w });
  it('follows Privacy until the workout has its own choice', () => {
    expect(says({})).toBe('Followers can see this');
    expect(says({ section: 'only_me' })).toBe('Not shared with friends');
    expect(says({ section: 'only_me', item: 'followers' })).toBe('Followers can see this');
    expect(says({ item: 'only_me' })).toBe('Not shared with friends');
  });
  it('a private account is never open to everyone, and says so', () => {
    expect(says({ section: 'everyone' })).toBe('Followers can see this');
    expect(says({ section: 'everyone', account: 'public' })).toBe('Everyone on Incline can see this');
    expect(audienceChoice(null, 'private', 'everyone').hint).toContain('People who follow you');
  });
  it('a workout from before Friends was on is not shown to anyone, unless older ones are shared', () => {
    expect(says({ startedAt: 10 })).toContain('before you turned on Friends');
    expect(says({ startedAt: 10, shareOlder: true })).toBe('Followers can see this');
  });
});

describe('friends feed: what the phone keeps', () => {
  const card = (id: string, handle: string) => ({ id, handle }) as SharedWorkout;
  const me = { on: true, following: 2 } as SocialMe;
  beforeEach(() => useFriends.getState().clear());
  const save = (user: string, part: Parameters<ReturnType<typeof useFriends.getState>['save']>[2], wipes = useFriends.getState().wipes) => useFriends.getState().save(user, wipes, part);

  it('drops friends’ cards after a week', () => {
    const day = 86_400_000;
    expect([feedStillKept(null, day), feedStillKept(0, 6 * day), feedStillKept(0, 7 * day)]).toEqual([false, true, false]);
  });
  it('an unfollowed person’s cards go at once', () => {
    save('sam', { feed: [card('a', 'leo'), card('b', 'mia')] });
    useFriends.getState().drop('leo');
    expect(useFriends.getState().feed.map((w) => w.id)).toEqual(['b']);
  });
  it('another account never gets the cards of the last one, not even from a late answer', () => {
    save('sam', { me });
    save('sam', { feed: [card('a', 'leo')] });
    const asked = useFriends.getState().wipes;
    useFriends.getState().clear();
    save('sam', { feed: [card('a', 'leo')] }, asked);
    expect(useFriends.getState()).toMatchObject({ userId: null, me: null, feed: [], feedAt: null, view: 'all' });
    save('sam', { feed: [card('a', 'leo')] });
    save('kim', { me });
    expect(useFriends.getState()).toMatchObject({ userId: 'kim', feed: [], feedAt: null });
  });
});

describe('friends feed: reading the server', () => {
  it('one workout brings every set; an answer of nothing is no workout', () => {
    const raw = { id: 'a', handle: 'leo', started_at: '2026-12-30T10:00:00Z', exercises: [{ name: 'Dip', sets: 2, weight: 0, reps: 8, list: [{ kind: 'drop', weight: 0, reps: 8 }, { reps: 'x' }] }] };
    expect(parseSharedWorkouts([raw])[0]!.exercises[0]!.list).toEqual([{ kind: 'drop', weightKg: 0, reps: 8 }, { kind: 'working', weightKg: 0, reps: 0 }]);
    expect(parseSharedWorkouts([null])).toEqual([]);
  });
  it('knows since when I share, and only asks for real workout ids', () => {
    expect(parseSocialMe({ on: true, since: '2026-12-30T10:00:00Z' })?.since).toBe(Date.parse('2026-12-30T10:00:00Z'));
    expect(parseSocialMe({ on: true })?.since).toBeNull();
    expect([routeWorkoutId('00000000-0000-4000-8000-000000000000'), routeWorkoutId('../x'), routeWorkoutId(undefined)]).toEqual(['00000000-0000-4000-8000-000000000000', null, null]);
  });
});
