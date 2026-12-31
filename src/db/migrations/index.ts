import type { SQLiteDatabase } from 'expo-sqlite';

import { migration002 } from './002_exercise_columns';
import { migration003 } from './003_exercisedb_columns';
import { migration004 } from './004_avatar_url';
import { migration005 } from './005_nullable_exercise_cols';
import { migration006 } from './006_owner_user_id';
import { migration007 } from './007_sync_readiness';
import { migration008 } from './008_program_builder';
import { migration009 } from './009_superset_group';
import { migration010 } from './010_body_measurements';
import { migration011 } from './011_set_type';
import { migration012 } from './012_warmup_backfill';
import { migration013 } from './013_workout_photos';
import { migration014 } from './014_set_rpe';
import { migration015 } from './015_program_workouts_updated_at';
import { migration016 } from './016_photo_sync_metadata';
import { migration017 } from './017_session_exercise_notes';
import { migration018 } from './018_set_sort_order';
import { migration019 } from './019_exercise_search_text';
import { migration020 } from './020_ai_activity';
import { migration021 } from './021_ai_activity_actor';
import { migration022 } from './022_gyms';
import { migration023 } from './023_chat';
import { migration024 } from './024_progression';
import { migration025 } from './025_set_rep_quality';
import { migration026 } from './026_coach_memory';
import { migration027 } from './027_template_versions';
import { migration028 } from './028_template_warmups';
import { migration029 } from './029_seed_exercise_identity';
import { migration030 } from './030_profile_identity';
import { migration031 } from './031_plan_goal';
import { migration032 } from './032_plan_steps';
import { migration033 } from './033_app_events';
import { migration034 } from './034_sync_merge';
import { migration035 } from './035_superset_numbers';
import { migration036 } from './036_workout_audience';
import { migration037 } from './037_routine_source';
import { migration038 } from './038_coach_suggestions';
import type { Migration } from './types';

export type { Migration } from './types';
export { hasColumn, hasTable } from './helpers';

/** Ordered migrations. Version numbers must be unique and increasing. */
export const MIGRATIONS: Migration[] = [
  migration002,
  migration003,
  migration004,
  migration005,
  migration006,
  migration007,
  migration008,
  migration009,
  migration010,
  migration011,
  migration012,
  migration013,
  migration014,
  migration015,
  migration016,
  migration017,
  migration018,
  migration019,
  migration020,
  migration021,
  migration022,
  migration023,
  migration024,
  migration025,
  migration026,
  migration027,
  migration028,
  migration029,
  migration030,
  migration031,
  migration032,
  migration033,
  migration034,
  migration035,
  migration036,
  migration037,
  migration038,
];

export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1]?.version ?? 1;

/**
 * Apply all migrations with version > currentVersion, in order.
 * Throws on failure so the caller does not bump the stored version.
 */
export async function runMigrations(
  db: SQLiteDatabase,
  currentVersion: number,
): Promise<number> {
  let version = currentVersion;
  for (const migration of MIGRATIONS) {
    if (migration.version <= version) continue;
    console.info(`[db] Applying migration ${migration.version}: ${migration.name}`);
    try {
      await migration.up(db);
    } catch (err) {
      console.error(`[db] Migration ${migration.version} (${migration.name}) failed`, err);
      throw err;
    }
    version = migration.version;
    await db.runAsync(
      "INSERT INTO schema_meta (key, value) VALUES ('version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      String(version),
    );
  }
  return version;
}
