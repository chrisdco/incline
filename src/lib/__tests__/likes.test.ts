import { beforeEach, describe, expect, it, vi } from 'vitest';

import { inboxAppHref, inboxWebHref, type InboxItem } from '@/contracts/inbox/items';
import { likesLabel, parseMyCounts, withMyLike } from '@/contracts/social/feed';
import type { SharedWorkout } from '@/contracts/social/people';
import { likeKey, sendFriends as sendLikes } from '@/lib/friends-outbox';
import { feedKey } from '@/lib/social';
import { queryClient } from '@/lib/query-client';
import { useFriends } from '@/store/friends-store';

vi.mock('@/db/kv', () => ({ kvStorage: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } }));
vi.mock('@/auth/use-app-auth', () => ({ useAppAuth: () => ({}) }));
vi.mock('@/sync/supabase-auth', () => ({ getAuthedSupabase: async () => null }));
vi.mock('@/components/ui/toast', () => ({ useToast: () => ({}) }));
vi.mock('expo-router', () => ({ useIsFocused: () => true }));

const waiting = () => useFriends.getState().likes;
const tap = (id: string, on: boolean) => useFriends.getState().like('u', id, on);

describe('likes: what shows', () => {
  it('puts my tap on top of the server’s count, once', () => {
    expect(withMyLike({ likes: 3, liked: false }, true)).toEqual({ likes: 4, liked: true });
    expect(withMyLike({ likes: 4, liked: true }, true)).toEqual({ likes: 4, liked: true });
    expect(withMyLike({ likes: 4, liked: true }, false)).toEqual({ likes: 3, liked: false });
    expect(withMyLike({ likes: 0, liked: true }, false).likes).toBe(0);
    expect(withMyLike({ likes: 3, liked: false }, undefined).likes).toBe(3);
  });
  it('reads counts of my own workouts, and nothing from a strange answer', () => {
    expect(parseMyCounts({ a: { likes: 2, comments: 1 }, b: { likes: 0, comments: 0 }, c: 'x', d: null })).toEqual({ a: { likes: 2, comments: 1 } });
    expect(parseMyCounts(null)).toEqual({});
    expect(parseMyCounts([1])).toEqual({});
    expect([likesLabel(1), likesLabel(2)]).toEqual(['1 like', '2 likes']);
  });
});

describe('likes: sending', () => {
  beforeEach(() => useFriends.getState().clear());

  it('keeps a like made offline and sends it later', async () => {
    tap('a', true);
    await expect(sendLikes('u', async () => { throw new Error('offline'); })).rejects.toThrow();
    expect(waiting()).toEqual({ a: true });
    const sent: unknown[] = [];
    await sendLikes('u', async (_, args) => { sent.push(args); return 'ok'; });
    expect(sent).toEqual([{ p_id: 'a', p_on: true }]);
    expect(waiting()).toEqual({});
  });
  it('a change of mind while it is being sent goes after it', async () => {
    tap('a', true);
    const sent: unknown[] = [];
    const call = async (_: string, args: Record<string, unknown>) => {
      sent.push(args.p_on);
      if (sent.length === 1) tap('a', false);
      return 'ok';
    };
    await Promise.all([sendLikes('u', call), sendLikes('u', call)]);
    expect(sent).toEqual([true, false]);
    expect(waiting()).toEqual({});
  });
  it('a workout that is gone and a full day don’t keep trying', async () => {
    tap('a', true);
    expect(await sendLikes('u', async () => 'gone')).toBeNull();
    expect(waiting()).toEqual({});
    // Enough for today: it stays for tomorrow, and the others still go.
    tap('b', true);
    tap('c', false);
    expect(await sendLikes('u', async (_, a) => (a.p_id === 'b' ? 'limit' : 'ok'))).toBe('limit');
    expect(waiting()).toEqual({ b: true });
  });
  it('never sends one account’s likes as another, or after signing out', async () => {
    tap('a', true);
    const call = vi.fn(async () => { useFriends.getState().clear(); return 'ok'; });
    await sendLikes('other', call);
    expect(call).not.toHaveBeenCalled();
    tap('b', true);
    await sendLikes('u', call);
    expect(call).toHaveBeenCalledTimes(1);
    useFriends.getState().like('other', 'c', true);
    expect(waiting()).toEqual({ c: true });
  });
  it('a request that never answers holds back nobody after a while, and never the next account', async () => {
    vi.useFakeTimers();
    tap('a', true);
    const first = sendLikes('u', () => new Promise(() => {})).catch((e: Error) => e.message);
    await vi.advanceTimersByTimeAsync(0);
    useFriends.getState().clear();
    useFriends.getState().like('v', 'b', true);
    await sendLikes('v', async () => 'ok');
    expect(waiting()).toEqual({});
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await first).toBe('timeout');
    vi.useRealTimers();
  });
  it('changes the card without making it look freshly read, and keeps the error', async () => {
    const key = feedKey('u');
    queryClient.setQueryData(key, { pages: [{ items: [{ id: 'a', likes: 1, liked: false }] }], pageParams: [null] }, { updatedAt: 1000 });
    queryClient.getQueryCache().find({ queryKey: key })!.setState({ status: 'error', error: new Error('failed') });
    tap('a', true);
    await sendLikes('u', async () => 'ok');
    expect(queryClient.getQueryState(key)).toMatchObject({ dataUpdatedAt: 1000, status: 'error', data: { pages: [{ items: [{ likes: 2, liked: true }] }] } });
    queryClient.clear();
  });
  it('a heart under a comment goes to its own function', async () => {
    tap(likeKey('comment', 'c'), true);
    const sent: unknown[] = [];
    await sendLikes('u', async (fn, a) => { sent.push([fn, a.p_id]); return 'ok'; });
    expect(sent).toEqual([['comments_like', 'c']]);
  });
  it('updates the kept card', async () => {
    const { wipes, save } = useFriends.getState();
    save('u', wipes, { feed: [{ id: 'a', likes: 1, liked: false } as SharedWorkout] });
    tap('a', true);
    await sendLikes('u', async () => 'ok');
    expect(useFriends.getState().feed[0]).toMatchObject({ likes: 2, liked: true });
  });
});

it('the note about likes opens my own workout, on the phone and on the web', () => {
  const id = '3f2b8c1e-0000-4000-8000-000000000001';
  const note = { kind: 'workout_like', link: 'workout', data: { workout: id } } as unknown as InboxItem;
  expect(inboxAppHref(note)).toBe(`/summary/${id}`);
  expect(inboxWebHref(note)).toBe(`/workouts/${id}`);
  expect(inboxAppHref({ ...note, data: { workout: '../x' } } as InboxItem)).toBeNull();
});
