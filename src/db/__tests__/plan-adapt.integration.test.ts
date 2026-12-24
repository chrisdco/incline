/**
 * plans-adapt over the real schema: a session marked lighter starts with half
 * the working sets; any other start (another routine, not marked) is normal.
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

import { ACTIVE_PROGRAM_KEY, createProgram, getActivePlanOverview, setProgramDay, updatePlanAdjustments } from '../queries/programs';
import { addExerciseToWorkout, addWarmUpSet, startWorkout } from '../queries/sessions';
import { addDays } from '@/contracts/plans/plan-progress';
import { withLight } from '@/contracts/plans/plan-shift';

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

// Monday 2026-11-02, local time; the plan starts that day.
const MON = new Date(2026, 10, 2).getTime();
const at = (days: number, hour = 18) => addDays(MON, days) + hour * 3_600_000;

async function exercise(id: number, name: string, primary: string, secondary: string[] = []) {
  await db().runAsync(
    `INSERT INTO exercises (id, name, primary_muscle, equipment, category, created_at, updated_at) VALUES (?, ?, ?, 'barbell', 'strength', 1, 1)`,
    id,
    name,
    primary,
  );
  for (const m of secondary) await db().runAsync('INSERT INTO exercise_secondary_muscles (exercise_id, muscle) VALUES (?, ?)', id, m);
}

async function routine(name: string, rows: [exerciseId: number, sets: number][]): Promise<number> {
  const res = await db().runAsync(
    `INSERT INTO workout_templates (name, description, category, difficulty, estimated_minutes, is_custom, uuid, created_at, updated_at)
     VALUES (?, '', 'strength', 'intermediate', 45, 1, ?, 1, 1)`,
    name,
    `tpl-${name}`,
  );
  for (const [i, [exerciseId, sets]] of rows.entries()) {
    await db().runAsync(
      `INSERT INTO template_exercises (template_id, exercise_id, sort_order, target_sets, target_reps_min, target_reps_max) VALUES (?, ?, ?, ?, 8, 12)`,
      res.lastInsertRowId,
      exerciseId,
      i,
      sets,
    );
  }
  return res.lastInsertRowId;
}

async function activate(programId: number) {
  await db().runAsync('INSERT INTO kv (key, value) VALUES (?, ?)', ACTIVE_PROGRAM_KEY, JSON.stringify({ programId, startedAt: MON, updatedAt: MON }));
}

const workingSets = async (logId: number) =>
  (await db().getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM set_entries WHERE workout_log_id = ? AND (set_type IS NULL OR set_type = 'working')", logId))!.n;

describe('lighter plan sessions (plans-adapt)', () => {
  afterEach(() => vi.useRealTimers());

  it('starts today\'s lighter session with half the sets, others unchanged', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(at(0, 9)); // Monday, week 1
    await exercise(1, 'Bench Press', 'chest');
    await exercise(2, 'Barbell Row', 'back');
    const upper = await routine('Upper', [[1, 4], [2, 3]]);
    const other = await routine('Other', [[1, 4]]);
    const programId = await createProgram('UL', '', 4);
    await setProgramDay(programId, 1, 1, upper);
    await activate(programId);

    const o = await getActivePlanOverview();
    const key = o!.today.key!;
    expect(o!.today.status).toBe('session');

    // Not marked: normal sets.
    expect(await workingSets(await startWorkout(upper, 'Upper'))).toBe(7);

    await updatePlanAdjustments((a) => withLight(a, [key], true));
    expect((await getActivePlanOverview())!.adjustments.light).toEqual([key]);
    // Marked: ceil(4/2) + ceil(3/2).
    expect(await workingSets(await startWorkout(upper, 'Upper again'))).toBe(4);
    // A different routine today is not the plan session.
    expect(await workingSets(await startWorkout(other, 'Other'))).toBe(4);
  });
});

const firstWeight = async (logId: number) =>
  (await db().getFirstAsync<{ w: number }>("SELECT weight AS w FROM set_entries WHERE workout_log_id = ? AND (set_type IS NULL OR set_type = 'working') ORDER BY set_index LIMIT 1", logId))!.w;

async function pastSet(exerciseId: number, at: number, weight: number) {
  const res = await db().runAsync(`INSERT INTO workout_logs (name, started_at, ended_at, created_at, updated_at) VALUES ('Past', ?, ?, ?, ?)`, at, at + 3_600_000, at, at);
  await db().runAsync(
    `INSERT INTO set_entries (workout_log_id, exercise_id, set_index, weight, reps, completed, set_type, created_at) VALUES (?, ?, 0, ?, 8, 1, 'working', ?)`,
    res.lastInsertRowId,
    exerciseId,
    weight,
    at,
  );
}

describe('comeback loads (PLANS §7)', () => {
  afterEach(() => vi.useRealTimers());

  it('starts ~10% lighter on a lift not done for 4+ weeks, as before otherwise', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(at(0, 9));
    await exercise(1, 'Bench Press', 'chest');
    await exercise(2, 'Barbell Row', 'back');
    await pastSet(1, at(-35), 100); // 5 weeks ago
    await pastSet(2, at(-7), 80); // last week
    const bench = await routine('Bench', [[1, 1]]);
    const row = await routine('Row', [[2, 1]]);
    expect(await firstWeight(await startWorkout(bench, 'Bench'))).toBe(90);
    expect(await firstWeight(await startWorkout(row, 'Row'))).toBe(80);
  });

  it('starts a pound lifter on whole 5 lb steps, warm-ups included', async () => {
    const LB = 0.45359237;
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(at(0, 9));
    await currentDb!.runAsync("INSERT INTO user_profile (id, unit, updated_at) VALUES (1, 'imperial', 1) ON CONFLICT(id) DO UPDATE SET unit = 'imperial'");
    await exercise(1, 'Bench Press', 'chest');
    await exercise(2, 'Barbell Row', 'back');
    await pastSet(1, at(-35), 225 * LB);
    await pastSet(2, at(-35), 135 * LB);
    const bench = await routine('Bench', [[1, 1]]);
    await currentDb!.runAsync('UPDATE template_exercises SET warmup_sets = 1 WHERE template_id = ?', bench);
    const log = await startWorkout(bench, 'Bench');
    await addExerciseToWorkout(log, 2);
    await addWarmUpSet(log, 2);
    const rows = await currentDb!.getAllAsync<{ weight: number }>('SELECT weight FROM set_entries WHERE workout_log_id = ? ORDER BY id', log);
    expect(rows.map((r) => Math.round((r.weight / LB) * 100) / 100)).toEqual([100, 200, 120, 60]);
  });
});
