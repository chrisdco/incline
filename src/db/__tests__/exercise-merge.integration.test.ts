/**
 * Same-lift merge (contracts/catalog/same-lift): the built-in pushdown and
 * its catalog twin each hold history; merge moves sets and routine rows onto
 * one record, queues them for sync, and Undo puts them back.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDbHandle } from './sqlite-adapter';

vi.mock('expo-crypto', () => {
  let n = 0;
  return {
    randomUUID: () => `test-uuid-${++n}`,
    CryptoDigestAlgorithm: { SHA256: 'SHA256' },
    digestStringAsync: async () => 'deadbeef',
  };
});
vi.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///tmp/',
  makeDirectoryAsync: async () => {},
  copyAsync: async () => {},
  deleteAsync: async () => {},
  getInfoAsync: async () => ({ exists: false }),
}));

vi.mock('@/sync/photo-blobs', () => ({
  checksumFile: async () => 'checksum',
  compressPhotoToJpeg: async () => 'file:///tmp/compressed.jpg',
  enqueuePhotoBlob: async () => {},
  localPhotoPath: () => 'file:///tmp/photo.jpg',
}));

let currentDb: TestDbHandle | null = null;
vi.mock('../client', () => ({
  openDatabase: async () => {
    if (!currentDb) throw new Error('test db not mounted');
    return currentDb;
  },
  openWriterDatabase: async () => {
    if (!currentDb) throw new Error('test db not mounted');
    return currentDb;
  },
  isDatabaseReady: () => currentDb != null,
  __resetDatabaseCacheForTests: () => {},
}));

import { getSameLiftCandidate, mergeExerciseHistory, undoExerciseMerge } from '../queries/exercise-merge';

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
const db = () => currentDb!;

async function exercise(id: number, name: string, externalId: string) {
  await db().runAsync(
    `INSERT INTO exercises (id, name, primary_muscle, equipment, category, external_id, created_at, updated_at) VALUES (?, ?, 'triceps', 'cable', 'strength', ?, 1, 1)`,
    id,
    name,
    externalId,
  );
}

async function logSets(exerciseId: number, n: number, at: number) {
  const log = await db().runAsync(`INSERT INTO workout_logs (name, uuid, started_at, ended_at, created_at, updated_at) VALUES ('Arms', ?, ?, ?, ?, ?)`, `log-${at}`, at, at + 3_600_000, at, at);
  for (let i = 0; i < n; i++) {
    await db().runAsync(
      `INSERT INTO set_entries (workout_log_id, exercise_id, set_index, weight, reps, completed, set_type, uuid, created_at) VALUES (?, ?, ?, 30, 10, 1, 'working', ?, ?)`,
      log.lastInsertRowId,
      exerciseId,
      i,
      `set-${at}-${i}`,
      at,
    );
  }
}

const count = async (id: number) => (await db().getFirstAsync<{ c: number }>('SELECT COUNT(*) c FROM set_entries WHERE exercise_id = ? AND deleted_at IS NULL', id))!.c;

describe('same-lift merge', () => {
  it('offers the twin, merges its sets onto this record, and undoes', async () => {
    await exercise(12, 'Triceps Cable Pushdown', 'seed:12');
    await exercise(500, 'Cable Pushdown', 'triceps/cable-pushdown');
    await exercise(501, 'Cable Pushdown With Rope Attachment', 'triceps/cable-pushdown-with-rope-attachment');
    await logSets(12, 3, 1_000_000);
    await logSets(500, 2, 2_000_000);

    expect(await getSameLiftCandidate(12)).toMatchObject({ exerciseId: 500, name: 'Cable Pushdown', sets: 2 });
    // A variant is a different lift: nothing to offer.
    expect(await getSameLiftCandidate(501)).toBeNull();

    const outboxBefore = (await db().getFirstAsync<{ c: number }>('SELECT COUNT(*) c FROM sync_outbox'))!.c;
    const merged = await mergeExerciseHistory(500, 12);
    expect(merged.setIds).toHaveLength(2);
    expect(await count(12)).toBe(5);
    expect(await count(500)).toBe(0);
    // Every moved set is queued for sync.
    expect((await db().getFirstAsync<{ c: number }>('SELECT COUNT(*) c FROM sync_outbox'))!.c).toBeGreaterThan(outboxBefore);
    // Nothing left to merge.
    expect(await getSameLiftCandidate(12)).toBeNull();

    await undoExerciseMerge(merged);
    expect(await count(12)).toBe(3);
    expect(await count(500)).toBe(2);
  });
});
