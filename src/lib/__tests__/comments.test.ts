import { beforeEach, describe, expect, it, vi } from 'vitest';

import { inboxAppHref, inboxGroupOf, type InboxItem } from '@/contracts/inbox/items';
import { commentRefusal, commentRows, parseCommentPage, type Comment, type WaitingComment } from '@/contracts/social/comments';
import { sendFriends } from '@/lib/friends-outbox';
import { useFriends } from '@/store/friends-store';

vi.mock('@/db/kv', () => ({ kvStorage: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } }));
vi.mock('@/auth/use-app-auth', () => ({ useAppAuth: () => ({}) }));
vi.mock('@/sync/supabase-auth', () => ({ getAuthedSupabase: async () => null }));
vi.mock('expo-router', () => ({ useIsFocused: () => true }));

const c = (id: string, at: number, thread: string | null = null, threadAt = at): Comment => ({ id, at, thread, threadAt, handle: 'leo', name: 'Leo', mine: false, text: id, likes: 0, liked: false });
const w = (id: string, thread: string | null = null, to: string | null = thread): WaitingComment => ({ id, workout: 'w', to, thread, text: id, at: 99 });
const shape = (rows: ReturnType<typeof commentRows>) => rows.map((r) => `${r.kind === 'comment' ? '' : `${r.kind}:`}${r.id}${r.kind !== 'missing' && r.reply ? '>' : ''}`);

describe('comments: the order they are read in', () => {
  it('keeps answers under their thread, whoever they answer', () => {
    expect(shape(commentRows([c('a', 1), c('b', 2), c('a1', 5, 'a', 1), c('a2', 6, 'a', 1)], []))).toEqual(['a', 'a1>', 'a2>', 'b']);
  });
  it('a thread whose first comment is gone keeps its place', () => {
    expect(shape(commentRows([c('b', 2), c('a1', 5, 'a', 1)], []))).toEqual(['missing:missing-a', 'a1>', 'b']);
  });
  it('what waits comes last in its thread, and once', () => {
    expect(shape(commentRows([c('a', 1), c('b', 2)], [w('x', 'a'), w('y'), w('b')]))).toEqual(['a', 'waiting:x>', 'b', 'waiting:y']);
  });
  it('reads the server strictly: gone is null, off is a page', () => {
    expect(parseCommentPage(null)).toBeNull();
    expect(parseCommentPage({ handle: 'leo', open: false, items: [] })).toMatchObject({ open: false, items: [], person: '@leo' });
    expect(parseCommentPage({ handle: 'leo', open: true, items: [{ id: 'a' }, { id: 'b', handle: 'mia', text: 'hi', at: '2026-12-30T10:00:00Z' }] })?.items).toMatchObject([{ id: 'b', name: '@mia', thread: null }]);
  });
  it('an answer nobody knows counts as refused, never as sent', () => {
    expect([commentRefusal('ok'), commentRefusal('off'), commentRefusal(null), commentRefusal('toString')]).toEqual([null, 'off', 'invalid', 'invalid']);
  });
});

describe('comments: sending', () => {
  beforeEach(() => useFriends.getState().clear());
  const left = () => useFriends.getState().waiting.map((x) => `${x.id}:${x.refused ?? ''}`);

  it('waits offline and goes once, in order', async () => {
    useFriends.getState().say('u', w('a'));
    useFriends.getState().say('u', w('b', 't'));
    await expect(sendFriends('u', async () => { throw new Error('offline'); })).rejects.toThrow();
    expect(left()).toEqual(['a:', 'b:']);
    const sent: unknown[] = [];
    await sendFriends('u', async (_, args) => { sent.push([args.p_id, args.p_to]); return 'ok'; });
    expect(sent).toEqual([['a', null], ['b', 't']]);
    expect(left()).toEqual([]);
  });
  it('a refused one stays with its words, and doesn’t hold back the next', async () => {
    useFriends.getState().say('u', w('a'));
    useFriends.getState().say('u', w('b'));
    await sendFriends('u', async (_, args) => (args.p_id === 'a' ? 'gone' : 'ok'));
    expect(left()).toEqual(['a:gone']);
    const call = vi.fn(async () => 'ok');
    await sendFriends('u', call);
    expect(call).not.toHaveBeenCalled();
    useFriends.getState().refuse('a', null);
    await sendFriends('u', call);
    expect(left()).toEqual([]);
  });
  it('one the server already took stops waiting, and is never written again', async () => {
    useFriends.getState().say('u', w('a'));
    await sendFriends('u', async () => 'had');
    expect(left()).toEqual([]);
  });
  it('one written while a heart is on its way goes with the same run', async () => {
    useFriends.getState().like('u', 'x', true);
    const sent: string[] = [];
    await sendFriends('u', async (fn) => {
      sent.push(fn);
      if (fn === 'social_like') useFriends.getState().say('u', w('late'));
      return 'ok';
    });
    expect(sent).toEqual(['social_like', 'comments_add']);
    expect(left()).toEqual([]);
  });
  it('never goes out as someone else', async () => {
    useFriends.getState().say('u', w('a'));
    const call = vi.fn(async () => 'ok');
    await sendFriends('v', call);
    expect(call).not.toHaveBeenCalled();
    useFriends.getState().say('v', w('b'));
    expect(left()).toEqual(['b:']);
  });
});

it('the note opens the comments, on any workout', () => {
  const id = '3f2b8c1e-0000-4000-8000-000000000001';
  const note = { kind: 'comment_reply', link: 'comments', data: { workout: id } } as unknown as InboxItem;
  expect(inboxAppHref(note)).toBe(`/(app)/comments/${id}`);
  expect(inboxGroupOf('workout_comment')).toBe('friends');
});
