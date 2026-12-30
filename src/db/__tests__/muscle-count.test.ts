/** The phone's muscle screen and Ask must count the same sets for the same muscles. */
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

import { shapeTrainingSummary, type NormSet } from '@/contracts/mcp/shape';
import { getPeriodStats, getProgressStats } from '../queries/progress';
import { getMonthlyRecap, getWeeklyRecap } from '../queries/recap';

let closeDb = () => {};
const now = Date.now();
const DAY = 86_400_000;

beforeEach(async () => {
  const t = createTestDatabase({ failOn: null });
  currentDb = t.db;
  closeDb = t.close;
  await t.db.runAsync("INSERT INTO exercises (id, name, primary_muscle, equipment, category, created_at, updated_at) VALUES (9001, 'Test press', 'chest', 'barbell', 'strength', 1, 1)");
  await t.db.runAsync("INSERT INTO exercise_secondary_muscles (exercise_id, muscle) VALUES (9001, 'triceps'), (9001, 'chest'), (9001, 'other')");
});

afterEach(() => {
  closeDb();
  currentDb = null;
});

const SETS: [type: string, weight: number, reps: number][] = [
  ['warmup', 40, 10],
  ['working', 80, 8],
  ['working', 80, 6],
  ['working', 0, 12], // bodyweight still counts as a set
  ['working', 80, 0], // no reps: not a set
  ['drop', 60, 10],
  ['failure', 80, 5],
];

async function logWorkout(id: number, at: number) {
  await currentDb!.runAsync('INSERT INTO workout_logs (id, name, started_at, ended_at, created_at, updated_at) VALUES (?, ?, ?, ?, 1, 1)', id, 'Push', at, at + 1);
  for (const [i, [type, weight, reps]] of SETS.entries()) {
    await currentDb!.runAsync(
      'INSERT INTO set_entries (workout_log_id, exercise_id, set_index, weight, reps, completed, set_type, created_at, updated_at) VALUES (?, 9001, ?, ?, ?, 1, ?, 1, 1)',
      id, i, weight, reps, type,
    );
  }
}

describe('sets per muscle', () => {
  it('gives the same week the same numbers on the phone and in Ask', async () => {
    await logWorkout(1, now - DAY);
    const normSets = SETS.map(([setType, weightKg, reps], i) => ({
      logId: '1', startedAt: new Date(now - DAY).toISOString(), setIndex: i, setType, weightKg, reps,
      primaryMuscle: 'chest', secondaryMuscles: ['triceps', 'chest', 'other'],
    })) as unknown as NormSet[];
    const ask = shapeTrainingSummary(normSets, 1, now).sets_per_muscle_per_week;
    expect(Object.fromEntries(Object.entries(ask).map(([m, v]) => [m, v.weekly[0]]))).toEqual({ chest: 3, triceps: 1.5 });

    const expected = [
      { muscle: 'chest', sets: 3, volume: 80 * 8 + 80 * 6 },
      { muscle: 'triceps', sets: 1.5, volume: 0 },
    ];
    expect((await getPeriodStats('1w')).muscleDistribution).toEqual(expected);
    expect((await getProgressStats()).muscleDistribution).toEqual(expected);
  });

  it('counts the week and month reports the same way', async () => {
    await logWorkout(1, now);
    const sets = (list: { muscle: string; sets: number }[]) => list.map((m) => [m.muscle, m.sets]);
    // Warm-ups and drops out, half a set for the helper muscle.
    const expected = [['chest', 3], ['triceps', 1.5]];
    expect(sets((await getWeeklyRecap(now)).muscles)).toEqual(expected);
    expect(sets((await getMonthlyRecap(now)).muscles)).toEqual(expected);
  });

  it('counts the period before the same way', async () => {
    await logWorkout(1, now - 8 * DAY);
    const stats = await getPeriodStats('1w');
    expect(stats.muscleDistribution).toEqual([]);
    expect(stats.previousMuscleDistribution.map((m) => [m.muscle, m.sets])).toEqual([['chest', 3], ['triceps', 1.5]]);
  });
});
