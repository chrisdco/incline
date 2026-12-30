/** What a person has right after installing: nothing they did not do. */
import type { SQLiteDatabase } from 'expo-sqlite';
import { describe, expect, it, vi } from 'vitest';

import { ensureSyncUuids } from '../ensure-uuids';
import { removeSampleHistory, seedDatabase } from '../seed';
import { createTestDatabase } from './sqlite-adapter';

vi.mock('expo-crypto', () => ({ randomUUID: () => globalThis.crypto.randomUUID() }));

async function install(sampleHistory: boolean) {
  const { db } = createTestDatabase();
  await seedDatabase(db as unknown as SQLiteDatabase, { sampleHistory });
  await db.execAsync("UPDATE workout_logs SET uuid = 'log-' || id; UPDATE set_entries SET uuid = 'set-' || id");
  const count = async (sql: string) => (await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${sql}`))!.n;
  return { db, count, clean: () => removeSampleHistory(db as unknown as SQLiteDatabase) };
}

describe('a new install', () => {
  it('has exercises and routines, and no workouts', async () => {
    const { count } = await install(false);
    expect(await count('exercises')).toBeGreaterThan(20);
    expect(await count('workout_templates')).toBeGreaterThan(3);
    expect(await count('workout_logs')).toBe(0);
    expect(await count('set_entries')).toBe(0);
  });
});

describe('an install that was given made-up workouts', () => {
  const realWorkout = async (db: Awaited<ReturnType<typeof install>>['db'], startedAt: number) => {
    const { lastInsertRowId: id } = await db.runAsync(
      `INSERT INTO workout_logs (uuid, template_id, name, started_at, ended_at, duration_seconds, total_volume, unit, notes, created_at, updated_at)
       VALUES ('mine', 1, 'Full Body A', ?, ?, 2400, 300, 'metric', '', ?, ?)`,
      startedAt, startedAt + 2_400_000, startedAt, startedAt + 2_400_000,
    );
    await db.runAsync("INSERT INTO set_entries (uuid, workout_log_id, exercise_id, set_index, weight, reps, completed, rest_seconds, created_at) VALUES ('my-set', ?, 1, 0, 60, 5, 1, 90, ?)", id, startedAt + 2_400_000);
  };

  it('loses them once, and keeps every workout the person did, even one that looks alike', async () => {
    const { db, count, clean } = await install(true);
    expect(await count('workout_logs')).toBe(25);
    await realWorkout(db, Date.now() - 86_400_000 + 1234);
    expect(await clean()).toBe(25);
    expect(await db.getAllAsync('SELECT uuid FROM workout_logs')).toEqual([{ uuid: 'mine' }]);
    expect(await db.getAllAsync('SELECT uuid FROM set_entries')).toEqual([{ uuid: 'my-set' }]);
    expect(await clean()).toBe(0);
  });

  it('leaves the ones they changed or sent', async () => {
    const { db, count, clean } = await install(true);
    await db.runAsync("UPDATE workout_logs SET notes = 'good one' WHERE id = 3");
    await db.runAsync("INSERT INTO sync_base (table_name, row_uuid, row) VALUES ('workout_logs', 'log-5', '{}')");
    expect(await clean()).toBe(23);
    expect(await db.getAllAsync('SELECT id FROM workout_logs ORDER BY id')).toEqual([{ id: 3 }, { id: 5 }]);
    expect(await count('set_entries WHERE workout_log_id NOT IN (3, 5)')).toBe(0);
  });
});

describe('the second open, after the exercise library came in', () => {
  it('gives every exercise its own id in a few saves, not one each, and keeps the ids that were there', async () => {
    const { db } = await install(false);
    await db.execAsync(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 1300)
      INSERT INTO exercises (name, primary_muscle, equipment, category, created_at, updated_at) SELECT 'Library ' || i, 'chest', 'barbell', 'strength', 0, 0 FROM n`);
    await db.runAsync("UPDATE exercises SET uuid = 'kept' WHERE id = 1");
    const writes = vi.spyOn(db, 'runAsync');
    await ensureSyncUuids(db as unknown as SQLiteDatabase);
    expect(writes.mock.calls.length).toBeLessThan(20);
    const all = await db.getFirstAsync<{ n: number; ids: number }>('SELECT COUNT(*) AS n, COUNT(DISTINCT uuid) AS ids FROM exercises');
    expect(all!.n).toBeGreaterThan(1300);
    expect(all!.ids).toBe(all!.n);
    expect(await db.getFirstAsync('SELECT uuid FROM exercises WHERE id = 1')).toEqual({ uuid: 'kept' });
  });
});
