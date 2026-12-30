/**
 * What the Today widget reads, over the real schema: a routine's lifts and
 * targets, the workout finished today against the same one last time, and the
 * plan's sessions still to come.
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

import { createProgram, getTodayProgramSlot, setActiveProgram, setProgramDay, updatePlanAdjustments } from '../queries/programs';
import { withLight } from '@/contracts/plans/plan-shift';
import { getWidgetDoneToday, getWidgetRoutine, hasFinishedWorkout } from '../queries/widget-today';
import { addDays } from '@/contracts/plans/plan-progress';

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

async function seed() {
  for (const [id, name] of [[1, 'Bench Press'], [2, 'Dips']] as const) {
    await db().runAsync(
      `INSERT INTO exercises (id, name, primary_muscle, equipment, category, created_at, updated_at) VALUES (?, ?, 'chest', 'barbell', 'strength', 1, 1)`,
      id,
      name,
    );
  }
  const res = await db().runAsync(
    `INSERT INTO workout_templates (name, description, category, difficulty, estimated_minutes, is_custom, uuid, created_at, updated_at)
     VALUES ('Push', '', 'strength', 'intermediate', 45, 1, 'tpl-push', 1, 1)`,
  );
  const id = res.lastInsertRowId;
  for (const [i, sets] of [4, 3].entries()) {
    await db().runAsync(
      `INSERT INTO template_exercises (template_id, exercise_id, sort_order, target_sets, target_reps_min, target_reps_max) VALUES (?, ?, ?, ?, 8, 12)`,
      id,
      i + 1,
      i,
      sets,
    );
  }
  return id;
}

async function log(templateId: number, startedAt: number, sets: [exerciseId: number, weight: number, reps: number, type?: string][]) {
  const res = await db().runAsync(
    `INSERT INTO workout_logs (name, template_id, started_at, ended_at, created_at, updated_at) VALUES ('Push', ?, ?, ?, ?, ?)`,
    templateId,
    startedAt,
    startedAt + 3_600_000,
    startedAt,
    startedAt,
  );
  for (const [i, [exerciseId, weight, reps, type]] of sets.entries()) {
    await db().runAsync(
      `INSERT INTO set_entries (workout_log_id, exercise_id, set_index, weight, reps, completed, set_type, created_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
      res.lastInsertRowId,
      exerciseId,
      i,
      weight,
      reps,
      type ?? 'working',
      startedAt,
    );
  }
}

describe('today widget queries', () => {
  it('are empty on a new account', async () => {
    expect(await hasFinishedWorkout()).toBe(false);
    expect(await getWidgetDoneToday(at(0))).toBeNull();
    expect(await getWidgetRoutine(99, 'metric', {}, at(0))).toBeNull();
  });

  it('list a routine with its sets, and a rep target where no weight is known', async () => {
    const r = await getWidgetRoutine(await seed(), 'metric', {}, at(0));
    expect(r).toMatchObject({ name: 'Push', minutes: 45 });
    expect(r!.lifts.map((l) => [l.name, l.sets])).toEqual([['Bench Press', 4], ['Dips', 3]]);
    expect(r!.lifts.every((l) => l.reps > 0)).toBe(true);
  });

  it('compare the workout done today with the same routine last time', async () => {
    const push = await seed();
    await log(push, at(0), [[1, 40, 5, 'warmup'], [1, 80, 8], [2, 0, 10]]);
    await log(push, at(3), [[1, 90, 3, 'warmup'], [1, 82.5, 6], [1, 82.5, 7], [2, 0, 12]]);
    expect(await hasFinishedWorkout()).toBe(true);
    const done = await getWidgetDoneToday(at(3, 21));
    expect(done!.lifts.map((l) => [l.name, l.sets, l.topKg, l.prevTopKg, l.reps])).toEqual([
      ['Bench Press', 2, 82.5, 80, 7],
      ['Dips', 1, 0, 0, 12],
    ]);
    expect(await getWidgetDoneToday(at(4))).toBeNull();
  });

  it('the plan slot lists what is still to come, and drops a session once it is done', async () => {
    const push = await seed();
    const programId = await createProgram('P', '', 2);
    for (const day of [1, 4] as const) await setProgramDay(programId, 1, day, push);
    await setActiveProgram(programId, MON);
    const before = await getTodayProgramSlot(at(0, 9));
    expect(before!.sessionKey).not.toBeNull();
    expect(before!.light).toBe(false);
    await updatePlanAdjustments((a) => withLight(a, [before!.sessionKey!], true));
    expect((await getTodayProgramSlot(at(0, 9)))!.light).toBe(true);
    expect(before!.upcoming.map((u) => u.at)).toEqual([MON, addDays(MON, 3)]);
    expect(before!.upcoming[0]).toMatchObject({ templateId: push, name: 'Push' });
    await log(push, at(0, 10), [[1, 80, 8]]);
    const after = await getTodayProgramSlot(at(0, 12));
    expect(after!.sessionKey).toBeNull();
    expect(after!.upcoming.map((u) => u.at)).toEqual([addDays(MON, 3)]);
  });
});
