/**
 * Messages written on this phone, against the real schema: nothing is lost
 * offline, order holds, two sends at once don't double, and an unsent message
 * never outlives the account that wrote it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDbHandle } from './sqlite-adapter';

vi.mock('expo-crypto', () => {
  let n = 0;
  return { randomUUID: () => `msg-uuid-${++n}`, CryptoDigestAlgorithm: { SHA256: 'SHA256' }, digestStringAsync: async () => 'x' };
});

let currentDb: TestDbHandle | null = null;
vi.mock('../client', () => ({
  openDatabase: async () => currentDb!,
  openWriterDatabase: async () => currentDb!,
  isDatabaseReady: () => currentDb != null,
  __resetDatabaseCacheForTests: () => {},
}));

import { pendingLocalChanges } from '../account';
import { listLocalMessages, saveMessage, uploadMessages } from '../queries/messages';
import { wipeUserTables } from '../queries/profile';
import { mutate } from '../write';

let closeDb = () => {};
beforeEach(() => {
  closeDb();
  const t = createTestDatabase({ failOn: null });
  currentDb = t.db;
  closeDb = t.close;
});
afterEach(() => {
  closeDb();
  currentDb = null;
});

const unsent = async () => (await listLocalMessages()).filter((m) => !m.sent).map((m) => m.body);

describe('messages on the phone', () => {
  it('keeps what was written, trimmed, with what it is about', async () => {
    const subject = { type: 'workout', id: '7', label: 'Push day, 15 Dec' } as const;
    const thread = await saveMessage({ topic: 'bug', subject, context: { platform: 'android' }, body: '  Timer stopped ' });
    expect(await listLocalMessages()).toMatchObject([{ threadId: thread, topic: 'bug', subject, body: 'Timer stopped', sent: false }]);
    await expect(saveMessage({ body: '   ' })).rejects.toThrow();
  });

  it('waits offline, then sends in order and only once', async () => {
    const thread = await saveMessage({ body: 'one' });
    await saveMessage({ threadId: thread, body: 'two' });
    expect(await uploadMessages(async () => false)).toBe(0);
    expect(await unsent()).toEqual(['one', 'two']);
    const went: string[] = [];
    const send = async (m: { body: string }) => {
      went.push(m.body);
      return true;
    };
    // A sync and a tap on Send at the same moment.
    await Promise.all([uploadMessages(send), uploadMessages(send)]);
    expect(went).toEqual(['one', 'two']);
    expect(await unsent()).toEqual([]);
  });

  it('holds a conversation back behind its failed message, not the others', async () => {
    const a = await saveMessage({ body: 'a1' });
    await saveMessage({ threadId: a, body: 'a2' });
    await saveMessage({ body: 'b1' });
    await uploadMessages(async (m) => m.body !== 'a1');
    expect(await unsent()).toEqual(['a1', 'a2']);
  });

  it('carries on after a send throws', async () => {
    await saveMessage({ body: 'one' });
    await expect(uploadMessages(async () => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
    expect(await uploadMessages(async () => true)).toBe(1);
  });

  it('is counted before sign-out and gone after the wipe', async () => {
    await saveMessage({ body: 'private' });
    expect(await pendingLocalChanges()).toBe(1);
    await mutate(['app_events'], (tx) => wipeUserTables(tx));
    expect(await listLocalMessages()).toEqual([]);
    expect(await pendingLocalChanges()).toBe(0);
  });
});
