/**
 * Many rows at once leave exactly what one at a time does, in a number of
 * statements that does not grow with every row.
 */
import { afterEach, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDbHandle } from '@/db/__tests__/sqlite-adapter';

vi.mock('expo-crypto', () => ({ randomUUID: () => 'x' }));
vi.mock('expo-file-system', () => ({ File: class { exists = false; } }));
vi.mock('expo-file-system/legacy', () => ({ documentDirectory: 'file:///tmp/' }));
vi.mock('@/lib/env', () => ({ SUPABASE_URL: '', SUPABASE_ANON_KEY: '' }));
vi.mock('@/lib/telemetry/track', () => ({ track: () => {} }));
vi.mock('@/store/settings-store', () => ({}));
vi.mock('@/sync/photo-blobs', () => ({}));
vi.mock('@/sync/supabase-auth', () => ({}));

let currentDb: TestDbHandle;
let statements = 0;
vi.mock('@/db/client', () => ({ openDatabase: async () => currentDb, openWriterDatabase: async () => currentDb }));

import type { ApplyStatus } from '../cursor';
import { applyRemoteRow, applyRemoteRows } from '../engine';
import { enqueueSync, enqueueSyncMany } from '../outbox';

const closers: (() => void)[] = [];
afterEach(() => closers.splice(0).forEach((close) => close()));

const AT = Date.parse('2026-01-01T00:00:00Z');

async function phone(): Promise<TestDbHandle> {
  const { db, close } = createTestDatabase();
  closers.push(close);
  await db.runAsync(
    "INSERT INTO exercises (id, name, primary_muscle, equipment, category, external_id, created_at, updated_at) VALUES (1, 'Squat', 'quads', 'barbell', 'strength', 'ext-1', 0, 0)",
  );
  await db.runAsync(
    "INSERT INTO exercises (id, name, primary_muscle, equipment, category, is_custom, uuid, created_at, updated_at) VALUES (2, 'Mine', 'quads', 'barbell', 'strength', 1, 'mine', 0, 0)",
  );
  for (const id of [1, 2]) {
    await db.runAsync("INSERT INTO workout_logs (id, name, started_at, ended_at, uuid, created_at, updated_at) VALUES (?, 'W', 0, 1, ?, 0, 0)", id, `log-${id}`);
  }
  // One set already here, one with an edit still waiting to go up.
  for (const id of ['known', 'edited']) {
    await db.runAsync("INSERT INTO set_entries (workout_log_id, exercise_id, set_index, weight, reps, uuid, created_at) VALUES (1, 1, 0, 10, 5, ?, 0)", id);
  }
  currentDb = db;
  await enqueueSync('set_entries', 'edited', 'upsert', setPayload({ weight: 99, updated_at: AT + 9e9 }));
  return {
    ...db,
    runAsync: (sql, ...p) => (statements++, db.runAsync(sql, ...p)),
    getFirstAsync: (sql, ...p) => (statements++, db.getFirstAsync(sql, ...p)),
    getAllAsync: (sql, ...p) => (statements++, db.getAllAsync(sql, ...p)),
  };
}

const setPayload = (over: Record<string, unknown> = {}) => ({
  workout_log_uuid: 'log-1', exercise_ref: { ref: 'catalog', externalId: 'ext-1' }, set_index: 0, weight: 10, reps: 5, completed: 1,
  rest_seconds: null, superset_group: null, set_type: 'working', rpe: null, rep_quality: null, created_at: AT, updated_at: AT, deleted_at: null, ...over,
});

const iso = new Date(AT).toISOString();
const remote = (id: string, over: Record<string, unknown> = {}) => ({
  id, workout_log_id: 'log-1', ref_type: 'catalog', catalog_external_id: 'ext-1', user_exercise_id: null, set_index: 1, weight: 60, reps: 8,
  completed: true, rest_seconds: 90, superset_group: null, set_type: 'working', rpe: 8, rep_quality: null, created_at: iso, updated_at: iso, deleted_at: null, ...over,
});

async function contents(db: TestDbHandle) {
  return {
    sets: await db.getAllAsync('SELECT * FROM set_entries ORDER BY id'),
    base: await db.getAllAsync('SELECT * FROM sync_base ORDER BY row_uuid'),
    outbox: await db.getAllAsync('SELECT id, table_name, row_uuid, op, payload, fields, attempts, next_attempt_at FROM sync_outbox ORDER BY id'),
  };
}

it('applies a page of downloaded sets', async () => {
  const page = [
    remote('known', { weight: 70 }),
    remote('edited'),
    remote('deleted', { deleted_at: iso }),
    remote('deleted-too', { deleted_at: iso, workout_log_id: 'nowhere' }),
    remote('no-workout', { workout_log_id: 'nowhere' }),
    remote('no-exercise', { catalog_external_id: 'ext-gone' }),
    remote('custom', { ref_type: 'custom', catalog_external_id: null, user_exercise_id: 'mine', set_type: 'warmup', completed: false }),
    ...Array.from({ length: 250 }, (_, i) => remote(`new-${i}`, { workout_log_id: `log-${1 + (i % 2)}`, weight: i })),
  ];
  const one = await phone();
  currentDb = one;
  const want: ApplyStatus[] = [];
  for (const row of page) want.push(await applyRemoteRow('set_entries', row, 'user'));

  const many = await phone();
  currentDb = many;
  statements = 0;
  expect(await applyRemoteRows('set_entries', page, 'user')).toEqual(want);
  expect(statements).toBeLessThan(25);
  expect(want.slice(0, 7)).toEqual(['ok', 'ok', 'ok', 'ok', 'blocked', 'blocked', 'ok']);
  expect(await contents(many)).toEqual(await contents(one));
});

it('queues many edits', async () => {
  const edits = [
    { rowUuid: 'edited', op: 'upsert' as const, payload: setPayload({ reps: 7, updated_at: AT + 1 }) },
    // Nothing the server doesn't know: not queued.
    { rowUuid: 'known', op: 'upsert' as const, payload: setPayload({ set_index: 1, weight: 60, reps: 8, rest_seconds: 90, rpe: 8 }) },
    { rowUuid: 'gone', op: 'delete' as const, payload: null },
    ...Array.from({ length: 250 }, (_, i) => ({ rowUuid: `new-${i}`, op: 'upsert' as const, payload: setPayload({ weight: i }) })),
  ];
  const one = await phone();
  currentDb = one;
  await applyRemoteRow('set_entries', remote('known'), 'user');
  for (const e of edits) await enqueueSync('set_entries', e.rowUuid, e.op, e.payload);

  const many = await phone();
  currentDb = many;
  await applyRemoteRow('set_entries', remote('known'), 'user');
  statements = 0;
  await enqueueSyncMany('set_entries', edits);
  expect(statements).toBeLessThan(10);
  const got = await contents(many);
  expect(got).toEqual(await contents(one));
  expect(got.outbox).toHaveLength(252);
});
