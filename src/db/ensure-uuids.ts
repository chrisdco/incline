import * as Crypto from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';

import { hasColumn } from './migrations/helpers';

const UUID_TABLES = [
  'exercises',
  'workout_templates',
  'template_exercises',
  'workout_logs',
  'set_entries',
  'user_profile',
  'bodyweight_entries',
  'body_measurements',
  'programs',
  'program_workouts',
  'workout_photos',
  'gyms',
] as const;

/** Rows per statement: well under SQLite's limits, and one save each. */
const BATCH = 500;

/**
 * Backfill missing UUIDs (fresh seed rows, legacy inserts). Safe to call repeatedly.
 * Runs before the first screen, so never row by row: a new install's second open
 * has the whole exercise library (1300+) to do, and one save per row took 18 seconds.
 */
export async function ensureSyncUuids(db: SQLiteDatabase): Promise<void> {
  for (const table of UUID_TABLES) {
    if (!(await hasColumn(db, table, 'uuid'))) continue;
    const rows = await db.getAllAsync<{ id: number }>(
      `SELECT id FROM ${table} WHERE uuid IS NULL`,
    );
    for (let i = 0; i < rows.length; i += BATCH) {
      const uuids = Object.fromEntries(rows.slice(i, i + BATCH).map((row) => [row.id, Crypto.randomUUID()]));
      await db.runAsync(
        `UPDATE ${table} SET uuid = ids.value FROM json_each(?) AS ids WHERE ${table}.id = CAST(ids.key AS INTEGER) AND ${table}.uuid IS NULL`,
        JSON.stringify(uuids),
      );
    }
  }
}
