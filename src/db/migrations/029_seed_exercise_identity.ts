import type { SQLiteDatabase } from 'expo-sqlite';

import { SEED_EXERCISES } from '@/contracts/catalog/seed-exercises';
import type { Migration } from './types';

/**
 * Built-in exercises get a stored sync identity (#196). Synced rows already
 * call them `seed:<id>` (server, web and MCP read that), but the app derived
 * it from the local row id on every push. Storing it makes `external_id` the
 * one identity column for every catalog row. Bundled seeds are inserted with
 * their fixed ids, so `id` is the seed id here; only rows that are still
 * plain seeds (no external id, source 'seed') are touched.
 */
export const migration029: Migration = {
  version: 29,
  name: 'seed_exercise_identity',
  async up(db: SQLiteDatabase) {
    await backfillSeedExerciseIds(db);
  },
};

export async function backfillSeedExerciseIds(db: Pick<SQLiteDatabase, 'runAsync'>): Promise<void> {
  const ids = SEED_EXERCISES.map(([id]) => id);
  if (!ids.length) return;
  await db.runAsync(
    `UPDATE exercises SET external_id = 'seed:' || id
     WHERE is_custom = 0 AND external_id IS NULL AND source = 'seed' AND id IN (${ids.map(() => '?').join(',')})`,
    ...ids,
  );
}
