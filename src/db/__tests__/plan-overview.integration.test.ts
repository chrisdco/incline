/**
 * The plan screen's query (getActivePlanOverview, PLANS.md §3, §5) over the
 * real schema: activate a plan, log a session, miss one, an empty account.
 * Proves the SQL side (logs in the plan window, this week's working sets,
 * planned sets from this week's routines, experience) feeds the contract.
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

import { ACTIVE_PROGRAM_KEY, createProgram, getActivePlanOverview, getActivePlanReport, setProgramDay, updateProgram } from '../queries/programs';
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

async function logWorkout(name: string, startedAt: number, sets: [exerciseId: number, reps: number, type?: string][], finished = true) {
  const res = await db().runAsync(
    `INSERT INTO workout_logs (name, started_at, ended_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`,
    name,
    startedAt,
    finished ? startedAt + 3_600_000 : null,
    startedAt,
    startedAt,
  );
  for (const [i, [exerciseId, reps, type]] of sets.entries()) {
    await db().runAsync(
      `INSERT INTO set_entries (workout_log_id, exercise_id, set_index, weight, reps, completed, set_type, created_at) VALUES (?, ?, ?, 60, ?, 1, ?, ?)`,
      res.lastInsertRowId,
      exerciseId,
      i,
      reps,
      type ?? 'working',
      startedAt,
    );
  }
}

async function activate(programId: number) {
  await db().runAsync('INSERT INTO kv (key, value) VALUES (?, ?)', ACTIVE_PROGRAM_KEY, JSON.stringify({ programId, startedAt: MON, updatedAt: MON }));
}

describe('getActivePlanReport', () => {
  it('dates imported history by its workouts, not by the day of the import', async () => {
    await exercise(1, 'Bench Press', 'chest');
    const upper = await routine('Upper', [[1, 3]]);
    const programId = await createProgram('Block', '', 4);
    await setProgramDay(programId, 1, 1, upper);
    await updateProgram(programId, { keyLifts: [{ key: 'catalog:seed:1', name: 'Bench Press', target: { kg: 100, reps: 5 } }] });
    await activate(programId);
    await logWorkout('Upper', at(0), [[1, 5]]);
    await logWorkout('Upper', at(8), [[1, 5]]);
    for (let i = 0; i < 60; i++) await logWorkout('Old', at(-5 * (i + 1)), [[1, 5], [1, 5], [1, 5]]);
    // Imported on day 9 of the plan.
    await db().runAsync("UPDATE set_entries SET created_at = ?, weight = 100 WHERE workout_log_id IN (SELECT id FROM workout_logs WHERE name = 'Old')", at(9));

    const r = (await getActivePlanReport(at(9, 20)))!;
    const chest = r.muscles!.flatMap((p) => p.muscles.filter((m) => m.muscle === 'chest').map((m) => m.avg));
    expect(Math.max(...chest)).toBe(1);
    // 60 kg in the plan never beat the 100 kg before it.
    expect(r.records.count).toBe(0);
    expect((await getActivePlanOverview(at(9, 20)))!.keyLifts[0]).toMatchObject({ status: 'behind', startE1rm: 116.67, bestE1rm: 70 });
  });
});

describe('getActivePlanOverview (plan screen)', () => {
  it('is null on an empty account and with no active plan', async () => {
    expect(await getActivePlanOverview(at(1))).toBeNull();
    await createProgram('Block', '', 4);
    expect(await getActivePlanOverview(at(1))).toBeNull();
  });

  it('shows this week, adherence and sets vs band after a logged and a missed session', async () => {
    await exercise(1, 'Bench Press', 'chest', ['triceps', 'shoulders']);
    await exercise(2, 'Barbell Row', 'back', ['biceps']);
    await exercise(3, 'Squat', 'quads', ['glutes']);
    const upper = await routine('Upper', [[1, 4], [2, 4]]);
    const lower = await routine('Lower', [[3, 4]]);
    const deload = await routine('Upper (Deload)', [[1, 2], [2, 2]]);
    const programId = await createProgram('UL', '', 4);
    for (const week of [1, 2, 3]) {
      await setProgramDay(programId, week, 1, upper); // Mon
      await setProgramDay(programId, week, 3, lower); // Wed
      await setProgramDay(programId, week, 5, upper); // Fri
    }
    await setProgramDay(programId, 4, 1, deload);
    await activate(programId);

    // Week 1 all done; week 2: Mon done with 3 bench + 1 warm-up + 2 rows, Wed missed; today is Fri.
    await logWorkout('Upper', at(0), [[1, 8], [2, 8]]);
    await logWorkout('Lower', at(2), [[3, 5]]);
    await logWorkout('Upper', at(4), [[1, 8]]);
    await logWorkout('Upper', at(7), [[1, 8], [1, 8], [1, 8], [1, 10, 'warmup'], [2, 8], [2, 8]]);
    // An unfinished workout never counts.
    await logWorkout('Lower', at(9), [[3, 5]], false);

    const o = await getActivePlanOverview(at(11, 9));
    expect(o).not.toBeNull();
    expect(o!.programName).toBe('UL');
    expect(o!.week).toBe(2);
    expect(o!.phase).toBe('build');
    expect(o!.phases.map((p) => p.phase)).toEqual(['base', 'build', 'peak', 'deload']);
    // Wednesday's missed Lower moves to today; Friday's Upper slides to Saturday (plan-shift).
    expect(o!.today).toMatchObject({ status: 'session', planned: 'Lower', movedFrom: addDays(MON, 9) });
    expect(o!.thisWeek.map((d) => [d.status, d.planned])).toEqual([['done', 'Upper'], ['today', 'Lower'], ['upcoming', 'Upper']]);
    expect(o!.thisWeek[2]!.date).toBe(addDays(MON, 12));
    expect(o!.adherence).toMatchObject({ weekDone: 1, weekDue: 2, done: 4, due: 5, scheduled: 10 });

    const by = Object.fromEntries(o!.muscles!.map((m) => [m.muscle, m]));
    // Done this week: 3 working bench (warm-up excluded) → chest 3, shoulders 1.5; 2 rows → back 2.
    expect(by.chest).toMatchObject({ done: 3, planned: 8, band: [10, 16], status: 'below' });
    expect(by.shoulders).toMatchObject({ done: 1.5, planned: 4 });
    expect(by.back).toMatchObject({ done: 2, planned: 8 });
    // Planned: Upper twice (bench 4 + row 4 each) and Lower once (squat 4).
    expect(by.quads).toMatchObject({ done: 0, planned: 4 });
    expect(by.glutes).toMatchObject({ planned: 2 });
  });

  it('shifts, skips and pauses through the stored adjustments', async () => {
    await exercise(1, 'Bench Press', 'chest');
    await exercise(3, 'Squat', 'quads');
    const upper = await routine('Upper', [[1, 4]]);
    const lower = await routine('Lower', [[3, 4]]);
    const programId = await createProgram('UL', '', 3);
    for (const week of [1, 2, 3]) {
      await setProgramDay(programId, week, 1, upper);
      await setProgramDay(programId, week, 3, lower);
    }
    // Week 1 done; nothing in week 2; it's Monday of week 3: the plan paused on week 2.
    await db().runAsync('INSERT INTO kv (key, value) VALUES (?, ?)', ACTIVE_PROGRAM_KEY, JSON.stringify({ programId, startedAt: MON, updatedAt: MON }));
    await logWorkout('Upper', at(0), [[1, 8]]);
    await logWorkout('Lower', at(2), [[3, 5]]);
    const paused = await getActivePlanOverview(at(14, 9));
    expect(paused!.week).toBe(2);
    expect(paused!.progress.pauses).toEqual([addDays(MON, 7)]);
    expect(paused!.endsOn).toBe(addDays(MON, 27));
    expect(paused!.today).toMatchObject({ status: 'session', planned: 'Upper', key: '2026-11-16#0' });

    // Skip today's Upper: nothing today, Lower stays Wednesday.
    await db().runAsync('UPDATE kv SET value = ? WHERE key = ?', JSON.stringify({ programId, startedAt: MON, updatedAt: MON, adjustments: { v: 1, skips: ['2026-11-16#0'], postpones: [] } }), ACTIVE_PROGRAM_KEY);
    const skipped = await getActivePlanOverview(at(14, 9));
    expect(skipped!.today.status).toBe('rest');
    expect(skipped!.thisWeek.map((d) => d.status)).toEqual(['skipped', 'upcoming']);
  });

  it('uses the profile experience for the band', async () => {
    await db().runAsync(
      `INSERT INTO user_profile (id, name, goal, unit, experience_level, onboarding_completed, updated_at) VALUES (1, 'T', 'general', 'metric', 'beginner', 1, 1)`,
    );
    const programId = await createProgram('Solo', '', 1);
    await activate(programId);
    const o = await getActivePlanOverview(at(1));
    expect(o!.muscles![0]!.band).toEqual([6, 10]);
    expect(o!.thisWeek).toEqual([]);
    expect(o!.today.status).toBe('rest');
  });
});
