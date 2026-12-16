import { describe, expect, it } from 'vitest';

import { filterInbox, inboxAppHref, inboxWebHref } from '@/contracts/inbox/items';
import { contextText, MESSAGE_MAX, messageText, parseReply, parseSubject, threadTitle, type Thread } from '@/contracts/people/threads';
import type { LocalMessage } from '@/db/queries/messages';
import { mergeMessages, mergeThreads } from '@/lib/messages-merge';

const T = 'c0000000-0000-4000-8000-000000000001';
const local = (over: Partial<LocalMessage>): LocalMessage => ({ id: 'm1', threadId: T, topic: 'bug', subject: null, context: {}, body: 'hi', at: 2000, sent: false, ...over });
const thread: Thread = { id: T, topic: 'bug', subject: null, status: 'answered', created_at: '2026-12-16T08:00:00Z', updated_at: '2026-12-16T08:00:00Z' };

describe('message shapes', () => {
  it('takes text that fits and nothing else', () => {
    expect(messageText('  hi ')).toBe('hi');
    expect(messageText(' ')).toBeNull();
    expect(messageText('x'.repeat(MESSAGE_MAX + 1))).toBeNull();
    expect(parseReply({ id: T, body: 'ok' })).toEqual({ id: T, body: 'ok' });
    expect(parseReply({ id: 'nope', body: 'ok' })).toBeNull();
  });

  it('reads a subject from route params, or leaves it out', () => {
    expect(parseSubject({ type: 'workout', id: '7', label: 'Push day' })).toEqual({ type: 'workout', id: '7', label: 'Push day' });
    expect(parseSubject({ type: 'person', id: '7', label: 'x' })).toBeNull();
    expect(parseSubject({})).toBeNull();
    expect(threadTitle({ topic: 'idea', subject: null })).toBe('An idea');
    expect(threadTitle({ topic: 'bug', subject: { type: 'workout', id: '7', label: 'Push day' } })).toBe('Workout: Push day');
  });

  it('writes the details line from known keys only', () => {
    expect(contextText({ app_version: '1.2.0', platform: 'android 36', secret: 'x', screen: 3 })).toBe('App 1.2.0, android 36');
    expect(contextText({ last_sync: '2026-12-15T18:20:00.000Z' })).toBe('last sync 2026-12-15 18:20 UTC');
    expect(contextText({})).toBe('');
  });
});

describe('inbox links', () => {
  it('opens the conversation, and only for a real id', () => {
    const item = { link: 'thread', data: { thread: T } };
    expect(inboxAppHref(item)).toBe(`/(app)/messages/${T}`);
    expect(inboxWebHref(item)).toBe(`/messages/${T}`);
    expect(inboxWebHref({ ...item, link: 'admin_thread' })).toBe(`/admin/messages/${T}`);
    expect(inboxAppHref({ link: 'thread', data: { thread: '../settings' } })).toBeNull();
    expect(filterInbox([{ kind: 'message_reply', read_at: null }], 'messages')).toHaveLength(1);
  });
});

describe('server and phone together', () => {
  it('shows a message once, and keeps the waiting one last', () => {
    const server = [
      { id: 'm1', thread_id: T, seq: 1, from_team: false, body: 'hi', created_at: '2026-12-16T08:00:00Z' },
      { id: 'r1', thread_id: T, seq: 2, from_team: true, body: 'hello', created_at: '2026-12-16T08:05:00Z' },
    ];
    const rows = mergeMessages(server, [local({ sent: true }), local({ id: 'm2', body: 'more' })]);
    expect(rows.map((r) => [r.id, r.mine, r.waiting])).toEqual([['m1', true, false], ['r1', false, false], ['m2', true, true]]);
  });

  it('lists a conversation started offline, and marks one with something waiting', () => {
    const rows = mergeThreads([thread], [local({ at: Date.parse('2026-12-16T09:00:00Z') }), local({ id: 'm3', threadId: 'other', at: 5 })]);
    expect(rows.map((r) => [r.id, r.waiting])).toEqual([[T, true], ['other', true]]);
    expect(mergeThreads([thread], [local({ sent: true })])[0]).toMatchObject({ status: 'answered', waiting: false });
  });
});
