/**
 * A sync that is still running when the phone signs out or switches accounts
 * must stop: its pulled pages belong to the old account, and by the time it
 * reads the outbox again the rows belong to the new one.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDbHandle } from '@/db/__tests__/sqlite-adapter';

let currentDb: TestDbHandle | null = null;

vi.mock('@/db/client', () => ({
  openDatabase: async () => currentDb,
  openWriterDatabase: async () => currentDb,
}));
vi.mock('expo-crypto', async () => ({ randomUUID: (await import('node:crypto')).randomUUID }));
vi.mock('@/lib/env', () => ({ SUPABASE_URL: 'https://x.test', SUPABASE_ANON_KEY: 'k' }));
vi.mock('expo-file-system', () => ({ File: class { exists = false; } }));
vi.mock('expo-file-system/legacy', () => ({ documentDirectory: 'file:///tmp/', deleteAsync: async () => {} }));
vi.mock('@/lib/query-client', () => ({ queryClient: { clear: () => {} } }));
vi.mock('@/store/active-workout-store', () => ({ useActiveWorkout: { getState: () => ({ clear: () => {} }) } }));
vi.mock('@/ai/byok', () => ({ resetAiSettings: async () => {} }));
vi.mock('@/lib/messages', () => ({ sendWaiting: async () => {} }));
vi.mock('@/lib/telemetry/events', () => ({ uploadAppEvents: async () => {} }));
vi.mock('@/store/settings-store', () => ({ applyRemoteAccountPrefs: vi.fn(), useSettings: { getState: () => ({ hiddenSeedTemplates: [], markWhatsNewSeen: () => {} }) }, resetAccountPreferences: () => {} }));
vi.mock('../photo-blobs', () => ({ drainPhotoBlobs: async () => {}, enqueuePhotoBlob: async () => {}, localPhotoPath: () => '' }));

/** A cloud per account; `onFetch` runs before a table's first page is answered. */
const cloud = new Map<string, Record<string, Record<string, unknown>[]>>();
const pushed: { as: string; table: string; ids: string[] }[] = [];
let onFetch: ((user: string, table: string) => Promise<void>) | null = null;
let onPush: ((user: string, table: string) => Promise<void>) | null = null;

function fakeClient(user: string) {
  const from = (table: string) => {
    let after: string | null = null;
    const query = {
      select: () => query,
      eq: () => query,
      or: (filter: string) => { after = /"([^"]+)"/.exec(filter)?.[1] ?? null; return query; },
      in: () => query,
      order: () => query,
      limit: () => query,
      maybeSingle: async () => ({ data: cloud.get(user)?.[table]?.[0] ?? null, error: null }),
      then: (resolve: (v: unknown) => void, reject: (e: unknown) => void) =>
        (async () => {
          await onFetch?.(user, table);
          return { data: (cloud.get(user)?.[table] ?? []).filter((r) => !after || String(r.updated_at) > after), error: null };
        })().then(resolve, reject),
    };
    return query;
  };
  const rpc = async (_: string, args: { p_table: string; p_ops: { row: { id: string } }[] }) => {
    pushed.push({ as: user, table: args.p_table, ids: args.p_ops.map((o) => o.row.id) });
    await onPush?.(user, args.p_table);
    return { data: args.p_ops.map((_op, idx) => ({ idx, status: 'applied', message: null })), error: null, status: 200 };
  };
  return { from, rpc };
}
vi.mock('../supabase-auth', () => ({
  syncBackendReady: () => true,
  clearAuthedSupabase: () => {},
  getSyncClient: async (_: unknown, userId: string) => ({ ok: true, client: fakeClient(userId) }),
}));

import { bindLocalAccount, completeAccountSwitch, signOutLocalAccount } from '@/db/account';
import { runSync } from '../engine';
import { enqueueSync } from '../outbox';

const getToken = async () => 't';
const at = (n: number) => new Date(Date.UTC(2026, 0, n)).toISOString();

function account(name: string, logs: string[]) {
  return {
    profiles: [{ user_id: name, name, updated_at: at(1) }],
    workout_logs: logs.map((id, i) => ({ id, name: `${name} workout`, started_at: at(1), ended_at: at(1), updated_at: at(i + 1) })),
  };
}
const workouts = () =>
  currentDb!.getAllAsync<{ name: string }>('SELECT DISTINCT name FROM workout_logs').then((r) => r.map((x) => x.name));

let close: () => void;
beforeEach(async () => {
  const t = createTestDatabase();
  currentDb = t.db;
  close = t.close;
  cloud.clear();
  pushed.length = 0;
  onFetch = onPush = null;
  cloud.set('ann', account('ann', ['a1', 'a2']));
  cloud.set('bob', account('bob', ['b1']));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  await bindLocalAccount('ann');
});
afterEach(() => {
  close();
  vi.restoreAllMocks();
});

/** Start Ann's sync and hold it at workout_logs until released. */
function heldSync() {
  let release!: () => void;
  let reached!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  const waiting = new Promise<void>((r) => { reached = r; });
  onFetch = async (user, table) => {
    if (user === 'ann' && table === 'workout_logs') { reached(); await gate; }
  };
  const run = runSync({ userId: 'ann', getToken });
  return { run, waiting, release };
}

describe('a sync still running at sign-out or switch', () => {
  it('writes nothing after sign-out: the next person does not see the old workouts', async () => {
    const ann = heldSync();
    await ann.waiting;
    await signOutLocalAccount();
    ann.release();
    expect((await ann.run).ok).toBe(false);
    expect(await workouts()).toEqual([]);
    await bindLocalAccount('bob');
    expect((await runSync({ userId: 'bob', getToken })).ok).toBe(true);
    expect(await workouts()).toEqual(['bob workout']);
  });

  it('does not hold up the new account, which syncs while the old run is stuck', async () => {
    const ann = heldSync();
    await ann.waiting;
    await completeAccountSwitch('bob');
    await runSync({ userId: 'bob', getToken });
    expect(await workouts()).toEqual(['bob workout']);
    ann.release();
    await ann.run;
    expect(await workouts()).toEqual(['bob workout']);
  });

  it('signing back in as the same person still pulls everything', async () => {
    const ann = heldSync();
    await ann.waiting;
    await signOutLocalAccount();
    await bindLocalAccount('ann');
    ann.release();
    await ann.run;
    onFetch = null;
    await runSync({ userId: 'ann', getToken });
    expect(await currentDb!.getAllAsync('SELECT uuid FROM workout_logs ORDER BY uuid')).toEqual([{ uuid: 'a1' }, { uuid: 'a2' }]);
  });

  it('never uploads the new account\'s changes as the old one', async () => {
    await enqueueSync('gyms', 'gym-ann', 'delete', { updated_at: 1 });
    onPush = async (user, table) => {
      if (user !== 'ann' || table !== 'gyms') return;
      await completeAccountSwitch('bob');
      await enqueueSync('bodyweight_entries', 'bw-bob', 'delete', { updated_at: 1 });
    };
    await runSync({ userId: 'ann', getToken });
    expect(pushed.filter((p) => p.as === 'ann').flatMap((p) => p.ids)).toEqual(['gym-ann']);
    await runSync({ userId: 'bob', getToken });
    expect(pushed.filter((p) => p.as === 'bob').flatMap((p) => p.ids)).toEqual(['bw-bob']);
  });
});
