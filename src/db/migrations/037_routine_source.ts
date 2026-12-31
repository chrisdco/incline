import type { SQLiteDatabase } from 'expo-sqlite';

import { hasColumn, hasTable } from './helpers';
import type { Migration } from './types';

/**
 * The friend's workout a routine was saved from: an id, never their name, so
 * the name can go when they do. Like 036, one saved on another phone may
 * already be waiting in sync_base.
 */
export const migration037: Migration = {
  version: 37,
  name: 'routine_source',
  async up(db: SQLiteDatabase) {
    if ((await hasTable(db, 'workout_templates')) && !(await hasColumn(db, 'workout_templates', 'source_workout'))) {
      await db.execAsync('ALTER TABLE workout_templates ADD COLUMN source_workout TEXT');
      if (await hasTable(db, 'sync_base')) {
        await db.execAsync(`UPDATE workout_templates SET source_workout = b.source
          FROM (SELECT row_uuid, json_extract(row, '$.source_workout_id') AS source FROM sync_base WHERE table_name = 'user_templates') b
          WHERE workout_templates.uuid = b.row_uuid AND b.source IS NOT NULL`);
      }
    }
  },
};
