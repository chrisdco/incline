/**
 * Reads over a long history, checked against the plain rule worked out in JS
 * from every row, on random workouts: deleted, unfinished, warm-ups, two
 * workouts at the same moment.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDbHandle } from './sqlite-adapter';

vi.mock('expo-crypto', () => ({ randomUUID: () => 'x' }));
let currentDb: TestDbHandle;
vi.mock('@/db/client', () => ({ openDatabase: async () => currentDb, openWriterDatabase: async () => currentDb }));

import { getLastSetsForExercises } from '../queries/exercises';

interface SetFact {
  id: number;
  log: number;
  exercise: number;
  index: number;
  weight: number;
  reps: number;
  type: string;
  startedAt: number;
  /** Finished, not deleted, ticked. */
  counts: boolean;
}

let close = () => {};
let sets: SetFact[] = [];

/** Same numbers every run (mulberry32). */
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function fill(seed: number): Promise<void> {
  const r = random(seed);
  const pick = (n: number) => Math.floor(r() * n);
  sets = [];
  for (let e = 1; e <= 4; e++) {
    await currentDb.runAsync(
      `INSERT INTO exercises (id, name, primary_muscle, equipment, category, created_at, updated_at) VALUES (?, ?, 'chest', 'barbell', 'strength', 0, 0)`,
      e, `Lift ${e}`,
    );
  }
  for (let log = 1; log <= 40; log++) {
    // Not in order, and some at the same moment.
    const startedAt = 1_760_000_000_000 + pick(25) * 86_400_000;
    const ended = r() > 0.1;
    const deleted = r() < 0.1;
    await currentDb.runAsync(
      `INSERT INTO workout_logs (id, name, started_at, ended_at, deleted_at, created_at, updated_at) VALUES (?, 'W', ?, ?, ?, 0, 0)`,
      log, startedAt, ended ? startedAt + 1 : null, deleted ? 1 : null,
    );
    for (let i = 0; i < 8; i++) {
      const s = {
        log, startedAt, exercise: 1 + pick(4), index: pick(4), weight: pick(12) * 2.5, reps: pick(9), type: r() < 0.2 ? 'warmup' : 'working',
      };
      const completed = r() > 0.1;
      const gone = r() < 0.1;
      const { lastInsertRowId } = await currentDb.runAsync(
        `INSERT INTO set_entries (workout_log_id, exercise_id, set_index, weight, reps, completed, set_type, deleted_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
        s.log, s.exercise, s.index, s.weight, s.reps, completed ? 1 : 0, s.type, gone ? 1 : null,
      );
      sets.push({ ...s, id: lastInsertRowId, counts: ended && !deleted && completed && !gone });
    }
  }
}

beforeEach(() => {
  const t = createTestDatabase();
  currentDb = t.db;
  close = t.close;
});
afterEach(() => close());

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

describe('last time for each exercise', () => {
  it.each(SEEDS)('is every set of its latest workout (history %i)', async (seed) => {
    await fill(seed);
    for (const kind of ['working', 'warmup'] as const) {
      const got = await getLastSetsForExercises([1, 2, 3, 4], kind);
      for (const exercise of [1, 2, 3, 4]) {
        const mine = sets.filter((s) => s.counts && s.exercise === exercise && s.type === kind);
        const last = Math.max(...mine.map((s) => s.startedAt));
        const want = mine.filter((s) => s.startedAt === last).sort((a, b) => a.index - b.index || a.id - b.id);
        expect(got[exercise]!.map((s) => [s.id, s.createdAt])).toEqual(want.map((s) => [s.id, s.startedAt]));
      }
    }
  });
});
