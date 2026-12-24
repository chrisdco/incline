/**
 * #195 and #196 against the real schema.
 * - Deleting a built-in routine soft-deletes it: past workouts keep their
 *   link, program days are not cascaded away, and the delete travels as the
 *   synced hiddenSeedTemplates pref (built-ins have no cloud row).
 * - Built-in exercises store `seed:<id>` as external_id, and refs resolve
 *   through that column; the integer fallback only ever matches a seed row.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDbHandle } from '@/db/__tests__/sqlite-adapter';

let currentDb: TestDbHandle | null = null;
const hidden: number[] = [];

vi.mock('@/db/client', () => ({
  openDatabase: async () => currentDb,
  openWriterDatabase: async () => currentDb,
  isDatabaseReady: () => currentDb != null,
  __resetDatabaseCacheForTests: () => {},
}));
vi.mock('expo-crypto', async () => ({ randomUUID: (await import('node:crypto')).randomUUID }));
vi.mock('@/store/settings-store', () => ({
  useSettings: { getState: () => ({ hideSeedTemplate: (id: number) => hidden.push(id), hiddenSeedTemplates: hidden }) },
}));

import { __resetDeviceIdForTests } from '@/lib/device-id';
import { wipeUserTables } from '../queries/profile';
import { deleteTemplate, hideSeedTemplates } from '../queries/templates';
import { backfillSeedExerciseIds } from '../migrations/029_seed_exercise_identity';
import { exerciseRefForId, resolveExerciseRef } from '@/sync/exercise-ref';
import type { Tx } from '../write';

let close: () => void;

async function seed(db: TestDbHandle) {
  // 1, 2: built-ins as an old install has them (no external_id yet).
  for (const [id, name] of [[1, 'Barbell Bench Press'], [2, 'Barbell Back Squat']] as const) {
    await db.runAsync(
      `INSERT INTO exercises (id, name, primary_muscle, movement_pattern, equipment, category, created_at, updated_at)
       VALUES (?, ?, 'chest', 'horizontal_push', 'barbell', 'strength', 1, 1)`,
      id, name,
    );
  }
  await db.runAsync(
    `INSERT INTO exercises (id, name, primary_muscle, equipment, category, is_custom, source, uuid, created_at, updated_at)
     VALUES (900, 'My Curl', 'biceps', 'dumbbell', 'strength', 1, 'custom', 'ex-900', 1, 1)`,
  );
  await db.runAsync(
    `INSERT INTO exercises (id, name, primary_muscle, equipment, category, source, external_id, created_at, updated_at)
     VALUES (901, 'Cable Row', 'back', 'cable', 'strength', 'exercisedb', '0861', 1, 1)`,
  );
  // Template 3: built-in. Template 50: custom.
  await db.runAsync(`INSERT INTO workout_templates (id, name, is_custom, created_at, updated_at) VALUES (3, 'Push Day', 0, 1, 1)`);
  await db.runAsync(`INSERT INTO workout_templates (id, name, is_custom, uuid, created_at, updated_at) VALUES (50, 'Mine', 1, 'tpl-50', 1, 1)`);
  await db.runAsync(
    `INSERT INTO template_exercises (id, template_id, exercise_id, sort_order, target_sets, target_reps_min, target_reps_max, rest_seconds, updated_at)
     VALUES (31, 3, 1, 0, 3, 5, 8, 120, 1)`,
  );
  await db.runAsync(`INSERT INTO programs (id, name, description, weeks, is_custom, created_at, updated_at) VALUES (1, 'PPL', '', 4, 0, 1, 1)`);
  await db.runAsync(`INSERT INTO program_workouts (id, program_id, template_id, week, day, sort_order) VALUES (1, 1, 3, 1, 1, 0)`);
  await db.runAsync(`INSERT INTO workout_logs (id, template_id, name, started_at, ended_at, created_at, updated_at) VALUES (7, 3, 'Push Day', 1, 2, 1, 1)`);
}

beforeEach(async () => {
  const t = createTestDatabase({ failOn: null });
  currentDb = t.db;
  close = t.close;
  hidden.length = 0;
  __resetDeviceIdForTests();
  await seed(t.db);
});

afterEach(() => {
  close();
  currentDb = null;
});

describe('deleting a built-in routine (#195)', () => {
  it('is that account\'s choice: a wipe brings the routine back for the next one', async () => {
    const db = currentDb!;
    await db.runAsync(
      `INSERT INTO template_exercises (id, template_id, exercise_id, sort_order, target_sets, target_reps_min, target_reps_max, updated_at, deleted_at)
       VALUES (32, 3, 2, 1, 3, 5, 8, 1, 5)`,
    );
    await deleteTemplate(3);
    await wipeUserTables(db as unknown as Tx);
    expect(await db.getFirstAsync('SELECT deleted_at FROM workout_templates WHERE id = 3')).toEqual({ deleted_at: null });
    expect(await db.getAllAsync('SELECT id FROM template_exercises WHERE deleted_at IS NULL')).toEqual([{ id: 31 }]);
  });

  it('soft-deletes it and its rows, keeps history and program days, and records the pref', async () => {
    const db = currentDb!;
    await deleteTemplate(3);

    const t = await db.getFirstAsync<{ deleted_at: number | null }>('SELECT deleted_at FROM workout_templates WHERE id = 3');
    expect(t?.deleted_at).not.toBeNull();
    const te = await db.getFirstAsync<{ deleted_at: number | null }>('SELECT deleted_at FROM template_exercises WHERE id = 31');
    expect(te?.deleted_at).not.toBeNull();
    // No cascade: the program day and the past workout's link survive.
    expect(await db.getFirstAsync('SELECT id FROM program_workouts WHERE id = 1')).not.toBeNull();
    expect((await db.getFirstAsync<{ template_id: number }>('SELECT template_id FROM workout_logs WHERE id = 7'))?.template_id).toBe(3);
    // Built-ins have no cloud row; the pref carries the delete instead.
    expect(await db.getAllAsync("SELECT * FROM sync_outbox WHERE table_name LIKE 'user_template%'")).toEqual([]);
    expect(hidden).toEqual([3]);
  });

  it('leaves the custom path alone (tombstones, no pref)', async () => {
    await deleteTemplate(50);
    const rows = await currentDb!.getAllAsync<{ op: string }>("SELECT op FROM sync_outbox WHERE table_name = 'user_templates'");
    expect(rows.map((r) => r.op)).toEqual(['delete']);
    expect(hidden).toEqual([]);
  });

  it('applying a pulled list hides built-ins only, and twice is a no-op', async () => {
    const db = currentDb!;
    await hideSeedTemplates(db as unknown as Tx, [3, 50, 999]);
    const first = await db.getFirstAsync<{ deleted_at: number }>('SELECT deleted_at FROM workout_templates WHERE id = 3');
    expect(first?.deleted_at).not.toBeNull();
    expect((await db.getFirstAsync<{ deleted_at: number | null }>('SELECT deleted_at FROM workout_templates WHERE id = 50'))?.deleted_at).toBeNull();
    await hideSeedTemplates(db as unknown as Tx, [3]);
    const again = await db.getFirstAsync<{ deleted_at: number }>('SELECT deleted_at FROM workout_templates WHERE id = 3');
    expect(again?.deleted_at).toBe(first?.deleted_at);
  });
});

describe('built-in exercise identity (#196)', () => {
  it('backfill stores seed:<id> on built-ins only', async () => {
    const db = currentDb!;
    await backfillSeedExerciseIds(db);
    const rows = await db.getAllAsync<{ id: number; external_id: string | null }>('SELECT id, external_id FROM exercises ORDER BY id');
    expect(rows).toEqual([
      { id: 1, external_id: 'seed:1' },
      { id: 2, external_id: 'seed:2' },
      { id: 900, external_id: null },
      { id: 901, external_id: '0861' },
    ]);
  });

  it('refs are the same key before and after the backfill, and resolve through the stored column', async () => {
    const db = currentDb!;
    const before = await exerciseRefForId(1);
    await backfillSeedExerciseIds(db);
    expect(await exerciseRefForId(1)).toEqual(before);
    expect(before).toEqual({ ref: 'catalog', externalId: 'seed:1' });
    expect(await resolveExerciseRef({ ref: 'catalog', externalId: 'seed:2' })).toBe(2);
    expect(await resolveExerciseRef({ ref: 'catalog', externalId: '0861' })).toBe(901);
  });

  it('the legacy integer fallback never lands on a non-seed row', async () => {
    // Not backfilled yet: seed:1 still resolves to the seed row.
    expect(await resolveExerciseRef({ ref: 'catalog', externalId: 'seed:1' })).toBe(1);
    // An id that is a custom or library exercise is not a built-in.
    expect(await resolveExerciseRef({ ref: 'catalog', externalId: 'seed:900' })).toBeNull();
    expect(await resolveExerciseRef({ ref: 'catalog', externalId: 'seed:901' })).toBeNull();
  });
});
