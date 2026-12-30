/** The phone import against the real schema, and the sync that follows a big one. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDbHandle } from './sqlite-adapter';

vi.mock('expo-crypto', async () => ({ randomUUID: (await import('node:crypto')).randomUUID }));

let currentDb: TestDbHandle | null = null;
vi.mock('../client', () => ({ openDatabase: async () => currentDb!, openWriterDatabase: async () => currentDb! }));
vi.mock('@/db/client', () => ({ openDatabase: async () => currentDb!, openWriterDatabase: async () => currentDb! }));

import { importWorkouts } from '../queries/import';
import type { PlannedExercise, PlannedWorkout } from '@/lib/import/plan';
import { keepFinished } from '@/sync/keep-finished';
import { supabasePullSource } from '@/sync/pull';
import { PULL_TABLES } from '@/sync/tables';

let closeDb = () => {};
beforeEach(() => {
  const t = createTestDatabase({ failOn: null });
  currentDb = t.db;
  closeDb = t.close;
});
afterEach(() => closeDb());

const DAY = 86_400_000;
const START = Date.UTC(2020, 0, 1, 9);
const exercise = (importName: string, weights: number[], notes = ''): PlannedExercise => ({
  importName, notes, sets: weights.map((weightKg) => ({ weightKg, reps: 5, rpe: null, setType: 'working' as const })),
});
const workout = (n: number, exercises: PlannedExercise[]): PlannedWorkout => ({
  key: String(n), name: `Workout ${n}`, startedAt: START + n * DAY, endedAt: START + n * DAY + 3_600_000, notes: '', exercises,
});
const nothingMatched = { exerciseIds: new Map<string, number | null>(), equipment: new Map() };

it('keeps exercise notes, the order of the sets, and the day they were done', async () => {
  await importWorkouts([workout(0, [
    exercise('Squat Thing', [60, 80, 70], 'belt on'),
    exercise('Row Thing', [40, 45]),
    exercise('squat thing', [50], 'slow'),
  ])], nothingMatched);

  const notes = await currentDb!.getAllAsync<{ name: string; notes: string }>(
    'SELECT e.name, n.notes FROM session_exercise_notes n JOIN exercises e ON e.id = n.exercise_id',
  );
  expect(notes).toEqual([{ name: 'Squat Thing', notes: 'belt on\nslow' }]);
  const sets = await currentDb!.getAllAsync<{ weight: number; created_at: number; updated_at: number }>(
    'SELECT weight, created_at, updated_at FROM set_entries ORDER BY COALESCE(sort_order, id), set_index',
  );
  expect(sets.map((s) => s.weight)).toEqual([60, 80, 70, 40, 45, 50]);
  expect(sets.every((s) => s.created_at === START && s.updated_at > START)).toBe(true);
});

it('asks the server about 1,000 imported workouts in requests it can take', async () => {
  await importWorkouts(Array.from({ length: 1000 }, (_, i) => workout(i, [exercise('Squat Thing', [60])])), nothingMatched);

  const asked: string[][] = [];
  const query = {
    select: () => query,
    eq: () => query,
    in: async (_col: string, ids: string[]) => {
      asked.push(ids);
      return { data: [], error: null };
    },
  };
  const source = supabasePullSource({ from: () => query } as never, 'user-a');
  const logs = PULL_TABLES.find((t) => t.table === 'workout_logs')!;
  await keepFinished((ids) => source.fetchByIds(logs, ids), async () => {}, async () => {});

  expect(Math.max(...asked.map((ids) => ids.length))).toBeLessThanOrEqual(100);
  expect(new Set(asked.flat()).size).toBe(1000);
});
