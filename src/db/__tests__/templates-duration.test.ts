/**
 * Routine duration honesty: create/duplicate/from-log must persist the real
 * duration instead of the old hardcoded 45 minutes.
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

import {
  createTemplate,
  createTemplateFromWorkoutLog,
  createTemplateWithExercises,
  duplicateTemplate,
  getTemplate,
  sanitizeEstimatedMinutes,
} from '../queries/templates';

let closeDb = () => {};

const faults: { failOn: RegExp | null } = { failOn: null };

function mountDb() {
  closeDb();
  faults.failOn = null;
  const t = createTestDatabase(faults);
  currentDb = t.db;
  closeDb = t.close;
}

beforeEach(() => {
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

async function minutesOf(id: number): Promise<number> {
  const row = await db().getFirstAsync<{ estimated_minutes: number }>(
    'SELECT estimated_minutes FROM workout_templates WHERE id = ?',
    id,
  );
  return row?.estimated_minutes ?? -1;
}

describe('sanitizeEstimatedMinutes', () => {
  it('clamps to a sane window with 45 fallback', () => {
    expect(sanitizeEstimatedMinutes(60)).toBe(60);
    expect(sanitizeEstimatedMinutes(3)).toBe(5);
    expect(sanitizeEstimatedMinutes(999)).toBe(240);
    expect(sanitizeEstimatedMinutes(Number.NaN)).toBe(45);
    expect(sanitizeEstimatedMinutes(undefined)).toBe(45);
  });
});

describe('createTemplate', () => {
  it('persists the given duration instead of 45', async () => {
    const id = await createTemplate('Push', '', 'intermediate', 60);
    expect(await minutesOf(id)).toBe(60);
  });

  it('defaults to 45 when omitted', async () => {
    const id = await createTemplate('Push', '', 'intermediate');
    expect(await minutesOf(id)).toBe(45);
  });
});

describe('a new routine', () => {
  it('starts at the level of the person making it', async () => {
    await db().runAsync("INSERT OR REPLACE INTO user_profile (id, name, goal, unit, experience_level, updated_at) VALUES (1, 'Sam', 'strength', 'metric', 'beginner', 1)");
    expect((await getTemplate(await createTemplate('Push', '', null)))?.difficulty).toBe('beginner');
    expect((await getTemplate(await createTemplate('Pull', '', 'advanced')))?.difficulty).toBe('advanced');
  });
});

describe('a routine made in the editor', () => {
  const row = (over: object = {}) => ({
    exerciseId: 1, targetSets: 3, targetRepsMin: 8, targetRepsMax: 12, restSeconds: 90, notes: '', supersetGroup: null, warmupSets: 0, ...over,
  });
  const total = async (table: string) => (await db().getFirstAsync<{ c: number }>(`SELECT COUNT(*) c FROM ${table}`))!.c;
  const make = () => createTemplateWithExercises('Push', '', 'beginner', 50, [
    row({ supersetGroup: 1_790_000_000_000, notes: 'Slow' }),
    row({ supersetGroup: 1_790_000_000_000, warmupSets: 2 }),
    row(),
  ]);

  beforeEach(async () => {
    await db().runAsync(`INSERT OR IGNORE INTO exercises (id, name, primary_muscle, equipment, category, is_custom, created_at, updated_at)
      VALUES (1, 'Bench', 'chest', 'barbell', 'strength', 0, 1, 1)`);
  });

  it('is saved whole, with everything it needs to sync', async () => {
    const id = await make();
    const t = await getTemplate(id);
    expect(t).toMatchObject({ name: 'Push', estimatedMinutes: 50 });
    expect(t!.exercises!.map((e) => [e.sortOrder, e.supersetGroup, e.warmupSets, e.notes])).toEqual([[0, 1, 0, 'Slow'], [1, 1, 2, ''], [2, null, 0, '']]);
    expect(await total("sync_outbox WHERE table_name = 'user_templates'")).toBe(1);
    expect(await total("sync_outbox WHERE table_name = 'user_template_exercises'")).toBe(3);
  });

  it('leaves nothing behind when an exercise fails, so trying again makes one routine', async () => {
    const before = await total('workout_templates');
    faults.failOn = /INSERT INTO template_exercises/;
    await expect(make()).rejects.toThrow(/injected fault/);
    faults.failOn = null;
    expect([await total('workout_templates'), await total('sync_outbox')]).toEqual([before, 0]);
    await make();
    expect(await total('workout_templates')).toBe(before + 1);
  });
});

describe('duplicateTemplate', () => {
  it('preserves the source duration', async () => {
    const src = await createTemplate('Push', '', 'intermediate', 75);
    const copy = await duplicateTemplate(src);
    expect(await minutesOf(copy)).toBe(75);
  });
});

describe('createTemplateFromWorkoutLog', () => {
  it('uses the finished session duration', async () => {
    await db().runAsync(
      `INSERT INTO exercises (id, name, primary_muscle, movement_pattern, equipment, category, created_at, updated_at)
       VALUES (1, 'Bench Press', 'chest', 'horizontal_push', 'barbell', 'strength', 1, 1)`,
    );
    await db().runAsync(
      `INSERT INTO workout_logs (id, name, started_at, ended_at, duration_seconds, total_volume, unit, created_at, updated_at)
       VALUES (1, 'Push', 100, 3700, 3600, 1000, 'metric', 1, 1)`,
    );
    await db().runAsync(
      `INSERT INTO set_entries (workout_log_id, exercise_id, set_index, weight, reps, completed, created_at, updated_at)
       VALUES (1, 1, 0, 80, 8, 1, 1, 1)`,
    );
    const id = await createTemplateFromWorkoutLog(1);
    expect(await minutesOf(id)).toBe(60);
    // Exercises still carried over.
    expect((await getTemplate(id))?.exercises?.length).toBe(1);
  });
});
