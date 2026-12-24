/**
 * Integration tests for the write path (Batch B): the REAL query modules
 * (sessions, outbox) run against the REAL current schema via a better-sqlite3
 * adapter standing in for expo-sqlite. Native modules are mocked at the
 * boundary (crypto ids, file system, photo blobs).
 *
 * Fault injection (faults.failOn) proves transaction atomicity: a throw
 * mid-finish/discard must roll back everything, not strand half-states.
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
  // Same handle: the adapter is one connection, mutate() BEGINs on it.
  openWriterDatabase: async () => {
    if (!currentDb) throw new Error('test db not mounted');
    return currentDb;
  },
  isDatabaseReady: () => currentDb != null,
  __resetDatabaseCacheForTests: () => {},
}));

import { onTablesChanged } from '../changes';
import {
  addExerciseToWorkout,
  addSet,
  clearWorkoutHistory,
  discardWorkout,
  finishWorkout,
  getPreviousTemplateVolume,
  getWorkoutLog,
  isLatestOfRoutine,
  removeExerciseFromWorkout,
  removeSet,
  reorderWorkoutExercises,
  replaceExerciseInWorkout,
  restoreSet,
  startWorkout,
  updateSet,
  retimeWorkoutLog,
} from '../queries/sessions';
import { getAllTimePrLeaderboard, getCelebrationPrExercises, getWorkoutPrs } from '../queries/coaching/prs';
import { getTemplateSuggestions } from '../queries/coaching/suggestions';
import { addExerciseToTemplate, createTemplate } from '../queries/templates';
import { getTypicalDurations } from '../queries/templates';
import { enqueueSync } from '../../sync/outbox';
import { volatileKey } from '../../lib/session-volatile';

const faults: { failOn: RegExp | null } = { failOn: null };
let closeDb = () => {};

function mountDb() {
  closeDb();
  const t = createTestDatabase(faults);
  currentDb = t.db;
  closeDb = t.close;
}

beforeEach(() => {
  faults.failOn = null;
  mountDb();
});

afterEach(() => {
  closeDb();
  currentDb = null;
});

function db(): TestDbHandle {
  if (!currentDb) throw new Error('test db not mounted');
  return currentDb;
}

async function seedExercise(id: number, name = `Ex ${id}`) {
  await db().runAsync(
    `INSERT INTO exercises (id, name, primary_muscle, movement_pattern, equipment, category, created_at, updated_at)
     VALUES (?, ?, 'chest', 'horizontal_push', 'barbell', 'strength', 1, 1)`,
    id,
    name,
  );
}

async function setIds(logId: number): Promise<number[]> {
  const rows = await db().getAllAsync<{ id: number }>(
    'SELECT id FROM set_entries WHERE workout_log_id = ? AND deleted_at IS NULL ORDER BY id',
    logId,
  );
  return rows.map((r) => r.id);
}

async function openLogCount(): Promise<number> {
  const row = await db().getFirstAsync<{ c: number }>(
    'SELECT COUNT(*) as c FROM workout_logs WHERE ended_at IS NULL AND deleted_at IS NULL',
  );
  return row?.c ?? 0;
}

async function outboxCount(): Promise<number> {
  const row = await db().getFirstAsync<{ c: number }>('SELECT COUNT(*) as c FROM sync_outbox');
  return row?.c ?? 0;
}

describe('startWorkout concurrency', () => {
  it('coalesces concurrent same-workout starts onto one log', async () => {
    const [a, b] = await Promise.all([startWorkout(null, 'A'), startWorkout(null, 'A')]);
    expect(a).toBe(b);
    expect(await openLogCount()).toBe(1);
  });

  it('lets genuinely different starts through', async () => {
    const [a, b] = await Promise.all([startWorkout(null, 'A'), startWorkout(null, 'B')]);
    expect(a).not.toBe(b);
    expect(await openLogCount()).toBe(2);
  });
});

describe('finishWorkout atomicity', () => {
  it('rolls back tombstones when the close fails', async () => {
    await seedExercise(1);
    const logId = await startWorkout(null, 'Push');
    await addExerciseToWorkout(logId, 1);
    const [id] = await setIds(logId);
    await updateSet(id, { completed: true, weight: 80, reps: 8 });
    const outboxBefore = await outboxCount();

    faults.failOn = /UPDATE workout_logs SET ended_at/;
    await expect(finishWorkout(logId)).rejects.toThrow('injected fault');
    faults.failOn = null;

    const sets = await db().getAllAsync<{ deleted_at: number | null }>(
      'SELECT deleted_at FROM set_entries WHERE workout_log_id = ?',
      logId,
    );
    expect(sets.every((s) => s.deleted_at == null)).toBe(true);
    const log = await db().getFirstAsync<{ ended_at: number | null }>(
      'SELECT ended_at FROM workout_logs WHERE id = ?',
      logId,
    );
    expect(log?.ended_at).toBeNull();
    // No partial outbox rows from the failed finish (only setup rows remain).
    expect(await outboxCount()).toBe(outboxBefore);
  });

  it('closes the log, tombstones incompletes and enqueues exactly once per row', async () => {
    await seedExercise(1);
    const logId = await startWorkout(null, 'Push');
    await addExerciseToWorkout(logId, 1);
    await addExerciseToWorkout(logId, 1);
    const [first, second] = await setIds(logId);
    await updateSet(first, { completed: true, weight: 80, reps: 8 });

    await finishWorkout(logId);

    const log = await db().getFirstAsync<{ ended_at: number | null; total_volume: number }>(
      'SELECT ended_at, total_volume FROM workout_logs WHERE id = ?',
      logId,
    );
    expect(log?.ended_at).not.toBeNull();
    expect(log?.total_volume).toBe(640);
    const gone = await db().getFirstAsync<{ deleted_at: number | null }>(
      'SELECT deleted_at FROM set_entries WHERE id = ?',
      second,
    );
    expect(gone?.deleted_at).not.toBeNull();
    // One outbox row per uuid despite multiple edits (coalesce contract).
    const outbox = await db().getAllAsync<{ row_uuid: string }>('SELECT row_uuid FROM sync_outbox');
    expect(new Set(outbox.map((r) => r.row_uuid)).size).toBe(outbox.length);
    expect(outbox.length).toBeGreaterThan(0);
  });
});

describe('discardWorkout atomicity', () => {
  it('keeps log and sets alive when the log delete fails', async () => {
    await seedExercise(1);
    const logId = await startWorkout(null, 'Push');
    await addExerciseToWorkout(logId, 1);

    faults.failOn = /UPDATE workout_logs SET deleted_at/;
    await expect(discardWorkout(logId)).rejects.toThrow('injected fault');
    faults.failOn = null;

    const sets = await db().getAllAsync<{ deleted_at: number | null }>(
      'SELECT deleted_at FROM set_entries WHERE workout_log_id = ?',
      logId,
    );
    expect(sets.every((s) => s.deleted_at == null)).toBe(true);
    expect(await openLogCount()).toBe(1);
  });
});

describe('finish / discard / remove are one transaction each (#141)', () => {
  async function seedVolatile(logId: number) {
    await db().runAsync('INSERT INTO kv (key, value) VALUES (?, ?)', volatileKey(logId), '{"pausedAt":1}');
  }

  async function hasVolatile(logId: number): Promise<boolean> {
    const row = await db().getFirstAsync<{ c: number }>(
      'SELECT COUNT(*) as c FROM kv WHERE key = ?',
      volatileKey(logId),
    );
    return (row?.c ?? 0) > 0;
  }

  async function logRow(logId: number) {
    return db().getFirstAsync<{ ended_at: number | null; deleted_at: number | null; notes: string }>(
      'SELECT ended_at, deleted_at, notes FROM workout_logs WHERE id = ?',
      logId,
    );
  }

  it('finish writes notes, closes the log and drops volatile kv together', async () => {
    await seedExercise(1);
    const logId = await startWorkout(null, 'Push');
    await addExerciseToWorkout(logId, 1);
    const [id] = await setIds(logId);
    await updateSet(id, { completed: true, weight: 80, reps: 8 });
    await seedVolatile(logId);

    await finishWorkout(logId, { notes: 'felt strong' });

    const log = await logRow(logId);
    expect(log?.ended_at).not.toBeNull();
    expect(log?.notes).toBe('felt strong');
    expect(await hasVolatile(logId)).toBe(false);
  });

  it('finish without notes keeps the saved ones', async () => {
    await seedExercise(1);
    const logId = await startWorkout(null, 'Push');
    await db().runAsync("UPDATE workout_logs SET notes = 'kept' WHERE id = ?", logId);

    await finishWorkout(logId);

    expect((await logRow(logId))?.notes).toBe('kept');
  });

  it('a failed finish enqueue rolls back notes, close and kv', async () => {
    await seedExercise(1);
    const logId = await startWorkout(null, 'Push');
    await addExerciseToWorkout(logId, 1);
    await addExerciseToWorkout(logId, 1);
    const [first] = await setIds(logId);
    await updateSet(first, { completed: true, weight: 80, reps: 8 });
    await seedVolatile(logId);
    const outboxBefore = await outboxCount();

    faults.failOn = /INSERT INTO sync_outbox/;
    await expect(finishWorkout(logId, { notes: 'lost' })).rejects.toThrow('injected fault');
    faults.failOn = null;

    const log = await logRow(logId);
    expect(log?.ended_at).toBeNull();
    expect(log?.notes).toBe('');
    expect(await setIds(logId)).toHaveLength(2);
    expect(await hasVolatile(logId)).toBe(true);
    expect(await outboxCount()).toBe(outboxBefore);
  });

  it('discard drops volatile kv in the same commit, and keeps it on failure', async () => {
    await seedExercise(1);
    const logId = await startWorkout(null, 'Push');
    await addExerciseToWorkout(logId, 1);
    await seedVolatile(logId);

    faults.failOn = /INSERT INTO sync_outbox/;
    await expect(discardWorkout(logId)).rejects.toThrow('injected fault');
    faults.failOn = null;
    expect((await logRow(logId))?.deleted_at).toBeNull();
    expect(await setIds(logId)).toHaveLength(1);
    expect(await hasVolatile(logId)).toBe(true);

    await discardWorkout(logId);
    expect((await logRow(logId))?.deleted_at).not.toBeNull();
    expect(await setIds(logId)).toHaveLength(0);
    expect(await hasVolatile(logId)).toBe(false);
  });

  it('a failed remove enqueue keeps every set of the exercise', async () => {
    await seedExercise(1);
    const logId = await startWorkout(null, 'Push');
    await addExerciseToWorkout(logId, 1);
    await addSet(logId, 1);
    const before = await setIds(logId);
    const outboxBefore = await outboxCount();

    faults.failOn = /INSERT INTO sync_outbox/;
    await expect(removeExerciseFromWorkout(logId, 1)).rejects.toThrow('injected fault');
    faults.failOn = null;

    expect(await setIds(logId)).toEqual(before);
    expect(await outboxCount()).toBe(outboxBefore);
  });
});

describe('clearWorkoutHistory', () => {
  it('tombstones every finished log in one commit and leaves the open session', async () => {
    await seedExercise(1);
    const finished: number[] = [];
    for (const name of ['Push', 'Pull', 'Legs']) {
      const id = await startWorkout(null, name);
      await addExerciseToWorkout(id, 1);
      await updateSet((await setIds(id))[0], { completed: true, weight: 50, reps: 5 });
      await finishWorkout(id);
      finished.push(id);
    }
    const open = await startWorkout(null, 'Arms');
    await addExerciseToWorkout(open, 1);
    await db().runAsync('INSERT INTO kv (key, value) VALUES (?, ?)', volatileKey(finished[0]), '{}');

    const begins = vi.spyOn(db(), 'execAsync');
    await clearWorkoutHistory();
    // One commit for logs/sets/kv and one for photos, however many logs.
    expect(begins.mock.calls.filter(([sql]) => /^BEGIN/.test(sql))).toHaveLength(2);
    begins.mockRestore();

    const live = await db().getAllAsync<{ id: number }>(
      'SELECT id FROM workout_logs WHERE deleted_at IS NULL',
    );
    expect(live.map((r) => r.id)).toEqual([open]);
    for (const id of finished) expect(await setIds(id)).toHaveLength(0);
    expect(await setIds(open)).toHaveLength(1);
    const kv = await db().getFirstAsync<{ c: number }>('SELECT COUNT(*) as c FROM kv WHERE key = ?', volatileKey(finished[0]));
    expect(kv?.c).toBe(0);
    const deletes = await db().getAllAsync<{ c: number }>(
      "SELECT COUNT(*) as c FROM sync_outbox WHERE table_name = 'workout_logs' AND op = 'delete'",
    );
    expect(deletes[0].c).toBe(finished.length);
  });

  it('rolls back the whole clear when an enqueue fails', async () => {
    await seedExercise(1);
    const id = await startWorkout(null, 'Push');
    await addExerciseToWorkout(id, 1);
    await updateSet((await setIds(id))[0], { completed: true, weight: 50, reps: 5 });
    await finishWorkout(id);

    faults.failOn = /INSERT INTO sync_outbox/;
    await expect(clearWorkoutHistory()).rejects.toThrow('injected fault');
    faults.failOn = null;
    expect(await setIds(id)).toHaveLength(1);
    const row = await db().getFirstAsync<{ deleted_at: number | null }>('SELECT deleted_at FROM workout_logs WHERE id = ?', id);
    expect(row?.deleted_at).toBeNull();
  });
});

describe('retimeWorkoutLog', () => {
  const times = async (id: number) =>
    db().getFirstAsync<{ started_at: number; ended_at: number | null; duration_seconds: number }>(
      'SELECT started_at, ended_at, duration_seconds FROM workout_logs WHERE id = ?',
      id,
    );
  const H = 3_600_000;

  async function finishedLog(): Promise<{ id: number; start: number; end: number }> {
    const id = await startWorkout(null, 'Push');
    await finishWorkout(id);
    const end = Date.now() - 2 * H;
    const start = end - H;
    // 50 min active in a 60 min window: 10 min paused.
    await db().runAsync(
      'UPDATE workout_logs SET started_at = ?, ended_at = ?, duration_seconds = ? WHERE id = ?',
      start, end, 3000, id,
    );
    return { id, start, end };
  }

  it('refuses duration and finish edits on an open log', async () => {
    const id = await startWorkout(null, 'Push');
    expect(await retimeWorkoutLog(id, { kind: 'duration', seconds: 3600 })).toEqual({ ok: false, error: 'not_finished' });
    expect((await times(id))?.ended_at).toBeNull();
  });

  it('earlier start keeps the finish and lengthens the duration', async () => {
    const { id, start, end } = await finishedLog();
    const r = await retimeWorkoutLog(id, { kind: 'start', startedAt: start - 15 * 60_000 });
    expect(r.ok).toBe(true);
    expect(await times(id)).toEqual({ started_at: start - 15 * 60_000, ended_at: end, duration_seconds: 3000 + 900 });
    const pushed = await db().getFirstAsync<{ payload: string }>(
      `SELECT o.payload FROM sync_outbox o JOIN workout_logs w ON w.uuid = o.row_uuid
       WHERE o.table_name = 'workout_logs' AND w.id = ?`,
      id,
    );
    expect(JSON.parse(pushed!.payload)).toMatchObject({ duration_seconds: 3900 });
  });

  it('a later finish keeps the start; duration edits move the finish', async () => {
    const { id, start, end } = await finishedLog();
    await retimeWorkoutLog(id, { kind: 'end', endedAt: end + 5 * 60_000 });
    expect(await times(id)).toEqual({ started_at: start, ended_at: end + 5 * 60_000, duration_seconds: 3300 });
    await retimeWorkoutLog(id, { kind: 'duration', seconds: 2700 });
    expect(await times(id)).toEqual({ started_at: start, ended_at: end + 5 * 60_000 - 600_000, duration_seconds: 2700 });
  });

  it('moving the date shifts the whole workout', async () => {
    const { id, start, end } = await finishedLog();
    const day = 24 * H;
    await retimeWorkoutLog(id, { kind: 'date', startedAt: start - day });
    expect(await times(id)).toEqual({ started_at: start - day, ended_at: end - day, duration_seconds: 3000 });
  });

  it('rejects a start after the finish without writing', async () => {
    const { id, start, end } = await finishedLog();
    expect(await retimeWorkoutLog(id, { kind: 'start', startedAt: end + 1 })).toEqual({ ok: false, error: 'start_after_end' });
    expect((await times(id))?.started_at).toBe(start);
  });
});

describe('exercise-level ops', () => {
  it('removes, replaces and reorders through getWorkoutLog order', async () => {
    await seedExercise(1, 'Bench');
    await seedExercise(2, 'Squat');
    await seedExercise(3, 'Row');
    const logId = await startWorkout(null, 'Full');
    await addExerciseToWorkout(logId, 1);
    await addExerciseToWorkout(logId, 2);

    const removed = await removeExerciseFromWorkout(logId, 2);
    expect(removed.removed).toBe(1);
    expect(removed.setIds).toHaveLength(1);
    let session = await getWorkoutLog(logId);
    expect(session?.sets.map((s) => s.exerciseId)).toEqual([1]);

    // Undo path (what the toast action drives): restore every removed set.
    for (const setId of removed.setIds) {
      await restoreSet(setId);
    }
    session = await getWorkoutLog(logId);
    expect(session?.sets.map((s) => s.exerciseId).sort()).toEqual([1, 2]);

    // Back to the pre-undo state for the reorder/replace checks below.
    await removeExerciseFromWorkout(logId, 2);
    session = await getWorkoutLog(logId);
    expect(session?.sets.map((s) => s.exerciseId)).toEqual([1]);

    await addExerciseToWorkout(logId, 2);
    await addExerciseToWorkout(logId, 3);
    await reorderWorkoutExercises(logId, [3, 2, 1]);
    session = await getWorkoutLog(logId);
    expect(session?.sets.map((s) => s.exerciseId)).toEqual([3, 2, 1]);

    // Complete a set on 3, then replace 2: completed work on 3 stays put.
    const three = session?.sets.find((s) => s.exerciseId === 3);
    await updateSet(three!.id, { completed: true, weight: 60, reps: 10 });
    await replaceExerciseInWorkout(logId, 2, 1);
    session = await getWorkoutLog(logId);
    const ids = session?.sets.map((s) => s.exerciseId) ?? [];
    expect(ids).toContain(3);
    expect(ids).not.toContain(2);
  });

  it('keeps the replaced exercise in its slot (#169)', async () => {
    await seedExercise(1);
    await seedExercise(2);
    await seedExercise(3);
    await seedExercise(4);
    const logId = await startWorkout(null, 'Push');
    await addExerciseToWorkout(logId, 1);
    await addExerciseToWorkout(logId, 2);
    await addExerciseToWorkout(logId, 3);
    // Nothing completed on 2: every old set drops, the slot must survive.
    await replaceExerciseInWorkout(logId, 2, 4);
    let session = await getWorkoutLog(logId);
    expect([...new Set(session?.sets.map((s) => s.exerciseId))]).toEqual([1, 4, 3]);

    // Completed work on the old exercise stays, directly after the replacement.
    const one = session?.sets.find((s) => s.exerciseId === 1);
    await updateSet(one!.id, { completed: true, weight: 50, reps: 5 });
    await replaceExerciseInWorkout(logId, 1, 2);
    session = await getWorkoutLog(logId);
    expect([...new Set(session?.sets.map((s) => s.exerciseId))]).toEqual([2, 1, 4, 3]);
  });

  it('restores a removed set', async () => {
    await seedExercise(1);
    const logId = await startWorkout(null, 'Push');
    await addExerciseToWorkout(logId, 1);
    const [id] = await setIds(logId);
    await removeSet(id);
    expect(await setIds(logId)).toEqual([]);
    await restoreSet(id);
    expect(await setIds(logId)).toEqual([id]);
  });
});

describe('outbox coalesce (real module)', () => {
  it('keeps the latest payload and resets attempts', async () => {
    await enqueueSync('set_entries', 'uuid-1', 'upsert', { reps: 8 });
    await enqueueSync('set_entries', 'uuid-1', 'upsert', { reps: 10 });
    const rows = await db().getAllAsync<{ payload: string; attempts: number }>(
      'SELECT payload, attempts FROM sync_outbox WHERE row_uuid = ?',
      'uuid-1',
    );
    expect(rows).toHaveLength(1);
    expect(JSON.parse(rows[0].payload)).toMatchObject({ reps: 10 });
    expect(rows[0].attempts).toBe(0);
  });
});

describe('mutate(): a failed enqueue rolls back the row change (#138)', () => {
  const failEnqueue = /INSERT INTO sync_outbox/;

  it('updateSet leaves the set untouched and rethrows', async () => {
    await seedExercise(1);
    const logId = await startWorkout(null, 'Push');
    await addExerciseToWorkout(logId, 1);
    const [id] = await setIds(logId);
    const outboxBefore = await outboxCount();

    faults.failOn = failEnqueue;
    await expect(updateSet(id, { completed: true, weight: 100, reps: 5 })).rejects.toThrow(
      'injected fault',
    );
    faults.failOn = null;

    const row = await db().getFirstAsync<{ weight: number; completed: number }>(
      'SELECT weight, completed FROM set_entries WHERE id = ?',
      id,
    );
    expect(row).toEqual({ weight: 0, completed: 0 });
    expect(await outboxCount()).toBe(outboxBefore);
  });

  it('addSet inserts nothing', async () => {
    await seedExercise(1);
    const logId = await startWorkout(null, 'Push');
    await addExerciseToWorkout(logId, 1);
    const before = await setIds(logId);

    faults.failOn = failEnqueue;
    await expect(addSet(logId, 1)).rejects.toThrow('injected fault');
    faults.failOn = null;

    expect(await setIds(logId)).toEqual(before);
  });

  it('removeSet keeps the set alive', async () => {
    await seedExercise(1);
    const logId = await startWorkout(null, 'Push');
    await addExerciseToWorkout(logId, 1);
    const [id] = await setIds(logId);

    faults.failOn = failEnqueue;
    await expect(removeSet(id)).rejects.toThrow('injected fault');
    faults.failOn = null;

    expect(await setIds(logId)).toEqual([id]);
  });

  it('startWorkout opens no log', async () => {
    faults.failOn = failEnqueue;
    await expect(startWorkout(null, 'Push')).rejects.toThrow('injected fault');
    faults.failOn = null;

    expect(await openLogCount()).toBe(0);
  });

  it('later writes still commit after a rollback', async () => {
    await seedExercise(1);
    const logId = await startWorkout(null, 'Push');
    await addExerciseToWorkout(logId, 1);
    const [id] = await setIds(logId);

    faults.failOn = failEnqueue;
    await expect(updateSet(id, { reps: 3 })).rejects.toThrow('injected fault');
    faults.failOn = null;
    await updateSet(id, { reps: 7 });

    const row = await db().getFirstAsync<{ reps: number }>('SELECT reps FROM set_entries WHERE id = ?', id);
    expect(row?.reps).toBe(7);
  });
});

describe('stored total_volume settles at finish, not per edit', () => {
  it('leaves an open log untouched on set edits, then settles on finish', async () => {
    await seedExercise(1);
    const logId = await startWorkout(null, 'Push');
    await addExerciseToWorkout(logId, 1);
    const [id] = await setIds(logId);
    const logBefore = await db().getFirstAsync<{ total_volume: number; updated_at: number }>(
      'SELECT total_volume, updated_at FROM workout_logs WHERE id = ?',
      logId,
    );

    await updateSet(id, { completed: true, weight: 100, reps: 5 });

    const logAfter = await db().getFirstAsync<{ total_volume: number; updated_at: number }>(
      'SELECT total_volume, updated_at FROM workout_logs WHERE id = ?',
      logId,
    );
    expect(logAfter).toEqual(logBefore);

    await finishWorkout(logId);
    const closed = await db().getFirstAsync<{ total_volume: number }>(
      'SELECT total_volume FROM workout_logs WHERE id = ?',
      logId,
    );
    expect(closed?.total_volume).toBe(500);
  });

  it('recomputes and re-enqueues a finished log when its sets change', async () => {
    await seedExercise(1);
    const logId = await startWorkout(null, 'Push');
    await addExerciseToWorkout(logId, 1);
    const [id] = await setIds(logId);
    await updateSet(id, { completed: true, weight: 100, reps: 5 });
    await finishWorkout(logId);

    await updateSet(id, { reps: 6 });
    const log = await db().getFirstAsync<{ total_volume: number; uuid: string }>(
      'SELECT total_volume, uuid FROM workout_logs WHERE id = ?',
      logId,
    );
    expect(log?.total_volume).toBe(600);
    const queued = await db().getFirstAsync<{ payload: string }>(
      'SELECT payload FROM sync_outbox WHERE row_uuid = ?',
      log!.uuid,
    );
    expect(JSON.parse(queued!.payload).total_volume).toBe(600);

    await removeSet(id);
    const emptied = await db().getFirstAsync<{ total_volume: number }>(
      'SELECT total_volume FROM workout_logs WHERE id = ?',
      logId,
    );
    expect(emptied?.total_volume).toBe(0);
  });
});

describe('table-change event', () => {
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

  it('emits the written tables once per commit and nothing on rollback', async () => {
    await seedExercise(1);
    const logId = await startWorkout(null, 'Push');
    await addExerciseToWorkout(logId, 1);
    const [id] = await setIds(logId);
    await tick();

    const seen: string[][] = [];
    const off = onTablesChanged((tables) => seen.push([...tables].sort()));
    try {
      await updateSet(id, { reps: 4 });
      await tick();
      expect(seen).toEqual([['set_entries', 'sync_outbox', 'workout_logs']]);

      faults.failOn = /INSERT INTO sync_outbox/;
      await expect(updateSet(id, { reps: 5 })).rejects.toThrow('injected fault');
      faults.failOn = null;
      await tick();
      expect(seen).toHaveLength(1);
    } finally {
      off();
    }
  });
});

describe('routine warm-ups (WORK-QUEUE 7)', () => {
  async function seedRoutine(warmups: number) {
    await seedExercise(1, 'Bench Press');
    await db().runAsync(
      `INSERT INTO workout_templates (id, name, is_custom, uuid, estimated_minutes, created_at, updated_at) VALUES (1, 'Push', 1, 'tpl-1', 50, 1, 1)`,
    );
    await db().runAsync(
      `INSERT INTO template_exercises (template_id, exercise_id, sort_order, target_sets, target_reps_min, target_reps_max, rest_seconds, warmup_sets, uuid, updated_at)
       VALUES (1, 1, 0, 3, 5, 8, 120, ?, 'te-1', 1)`,
      warmups,
    );
  }

  async function rows(logId: number) {
    return db().getAllAsync<{ set_index: number; set_type: string | null; weight: number; reps: number }>(
      'SELECT set_index, set_type, weight, reps FROM set_entries WHERE workout_log_id = ? AND deleted_at IS NULL ORDER BY set_index',
      logId,
    );
  }

  it('creates the warm-ups ahead of the working sets, ramped from last time', async () => {
    await seedRoutine(2);
    const first = await startWorkout(1, 'Push');
    expect((await rows(first)).map((r) => r.set_type ?? 'working')).toEqual(['warmup', 'warmup', 'working', 'working', 'working']);
    // Last time: 100 kg working sets, no warm-ups logged → ramp 40% / 75%.
    await db().runAsync("UPDATE set_entries SET weight = 100, reps = 5, completed = 1 WHERE workout_log_id = ? AND set_type IS NOT 'warmup'", first);
    await db().runAsync("UPDATE set_entries SET deleted_at = 1 WHERE workout_log_id = ? AND set_type = 'warmup'", first);
    await finishWorkout(first);
    const second = await startWorkout(1, 'Push');
    const r = await rows(second);
    expect(r.map((x) => [x.set_type ?? 'working', x.weight])).toEqual([
      ['warmup', 40],
      ['warmup', 75],
      ['working', 100],
      ['working', 100],
      ['working', 100],
    ]);
  });

  it('copies last time\'s warm-ups when there are some', async () => {
    await seedRoutine(1);
    const first = await startWorkout(1, 'Push');
    await db().runAsync("UPDATE set_entries SET weight = 60, reps = 8, completed = 1 WHERE workout_log_id = ? AND set_type = 'warmup'", first);
    await db().runAsync("UPDATE set_entries SET weight = 100, reps = 5, completed = 1 WHERE workout_log_id = ? AND set_type IS NOT 'warmup'", first);
    await finishWorkout(first);
    const r = await rows(await startWorkout(1, 'Push'));
    expect(r[0]).toMatchObject({ set_type: 'warmup', weight: 60, reps: 8 });
    expect(r[1]).toMatchObject({ weight: 100, reps: 5 });
  });
});

describe('getTypicalDurations', () => {
  const log = (template: number, startedAt: number, seconds: number, ended: number | null = startedAt + 1) =>
    db().runAsync(
      `INSERT INTO workout_logs (template_id, name, started_at, ended_at, duration_seconds, total_volume, unit, notes, created_at, updated_at)
       VALUES (?, 'Push', ?, ?, ?, 0, 'metric', '', 1, 1)`,
      template,
      startedAt,
      ended,
      seconds,
    );

  it('uses the last five finished workouts of each routine', async () => {
    for (const id of [1, 2, 3]) {
      await db().runAsync(
        `INSERT INTO workout_templates (id, name, description, category, difficulty, estimated_minutes, is_custom, uuid, created_at, updated_at)
         VALUES (?, ?, '', 'strength', 'beginner', 45, 1, ?, 1, 1)`,
        id,
        `R${id}`,
        `r-${id}`,
      );
    }
    await log(1, 10, 9000); // sixth newest: left out
    for (let i = 0; i < 5; i++) await log(1, 20 + i, (40 + i) * 60);
    await log(1, 99, 60, null); // still running: left out
    await log(2, 50, 30 * 60);
    const typical = await getTypicalDurations([1, 2, 3]);
    expect(typical.get(1)).toEqual({ minutes: 42, sessions: 5 });
    expect(typical.get(2)).toEqual({ minutes: 30, sessions: 1 });
    expect(typical.has(3)).toBe(false);
  });
});

describe('summary against last time', () => {
  it('knows the best earlier set, a short session, and when next time has passed', async () => {
    await db().runAsync(
      `INSERT INTO workout_templates (id, name, description, category, difficulty, estimated_minutes, is_custom, uuid, created_at, updated_at)
       VALUES (1, 'Push', '', 'strength', 'beginner', 45, 1, 'r-1', 1, 1)`,
    );
    await seedExercise(1, 'Bench');
    const finished = async (at: number, reps: number[]) => {
      const { lastInsertRowId: id } = await db().runAsync(
        `INSERT INTO workout_logs (template_id, name, started_at, ended_at, duration_seconds, total_volume, unit, notes, created_at, updated_at)
         VALUES (1, 'Push', ?, ?, 60, 0, 'metric', '', 1, 1)`,
        at,
        at + 1,
      );
      for (const [i, r] of reps.entries()) {
        await db().runAsync(
          `INSERT INTO set_entries (workout_log_id, exercise_id, set_index, weight, reps, completed, created_at, updated_at)
           VALUES (?, 1, ?, 77.5, ?, 1, ?, 1)`,
          id,
          i,
          r,
          at + i,
        );
      }
      return Number(id);
    };
    const first = await finished(1000, [6, 6, 5, 5, 5]);
    const second = await finished(2000, [8]);

    expect((await getWorkoutPrs(first))[0].previous).toBeNull();
    expect((await getWorkoutPrs(second))[0]).toMatchObject({ weight: 77.5, reps: 8, previous: { weight: 77.5, reps: 6 } });
    expect(await getPreviousTemplateVolume(second)).toMatchObject({ sets: 1, previousSets: 5 });
    expect(await isLatestOfRoutine(1, 1000)).toBe(false);
    expect(await isLatestOfRoutine(1, 2000)).toBe(true);
  });
});

describe('records', () => {
  it('are read once until something they rest on changes, then again', async () => {
    await seedExercise(1);
    await seedExercise(2);
    const logId = await startWorkout(null, 'A');
    await addExerciseToWorkout(logId, 1);
    const [set] = await setIds(logId);
    await updateSet(set!, { weight: 100, reps: 5, completed: true });
    expect(await getAllTimePrLeaderboard()).toEqual([]);
    await finishWorkout(logId);
    const best = async () => (await getAllTimePrLeaderboard())[0]?.maxWeight;
    expect(await best()).toBe(100);

    const reads = vi.spyOn(db(), 'getAllAsync');
    await Promise.all([best(), getCelebrationPrExercises([logId])]);
    expect(reads).not.toHaveBeenCalled();
    reads.mockRestore();

    await updateSet(set!, { weight: 110 });
    expect(await best()).toBe(110);
    await removeSet(set!);
    expect(await best()).toBeUndefined();
    await restoreSet(set!);
    expect(await best()).toBe(110);
    await expect(updateSetFails(set!)).rejects.toThrow();
    expect(await best()).toBe(110);
    await discardWorkout(logId);
    expect(await best()).toBeUndefined();
  });

  async function updateSetFails(set: number) {
    faults.failOn = /INTO sync_outbox/;
    try {
      await updateSet(set, { weight: 500 });
    } finally {
      faults.failOn = null;
    }
  }
});

describe('next time after a set ticked without a weight', () => {
  it('counts every ticked set, and says which part has no weight', async () => {
    await seedExercise(1, 'Bench');
    const routine = await createTemplate('Push', '', 'beginner');
    await addExerciseToTemplate(routine, 1, 3, 6, 8, 90);
    const log = await startWorkout(routine, 'Push');
    const [one, two] = await setIds(log);
    await updateSet(one, { weight: 60, reps: 8, completed: true });
    await updateSet(two, { weight: 0, reps: 8, completed: true });
    await finishWorkout(log);

    const [next] = await getTemplateSuggestions(routine, 'metric');
    expect(next.weight).toBe(60);
    expect(next.reasonText).toContain('You did 2 of 3 sets last time, but only 1 has a weight');
    expect(next.reason?.sentence).toContain('You did 2 of 3 sets');
  });
});
