import type { SQLiteDatabase } from 'expo-sqlite';

import { hasColumn, hasTable } from './helpers';
import type { Migration } from './types';

/**
 * Who sees one workout (docs/decisions/FRIENDS.md): 'everyone', 'followers',
 * 'only_me', or null for what Privacy says. On the workout itself, so a choice
 * made offline is never sent after the workout. A choice made on another phone
 * may already be in sync_base, left there by a version without this column:
 * starting from null would send that null back and show the workout again.
 */
export const migration035: Migration = {
  version: 35,
  name: 'workout_audience',
  async up(db: SQLiteDatabase) {
    if ((await hasTable(db, 'workout_logs')) && !(await hasColumn(db, 'workout_logs', 'audience'))) {
      await db.execAsync('ALTER TABLE workout_logs ADD COLUMN audience TEXT');
      if (await hasTable(db, 'sync_base')) {
        await db.execAsync(`UPDATE workout_logs SET audience = b.audience
          FROM (SELECT row_uuid, json_extract(row, '$.audience') AS audience FROM sync_base WHERE table_name = 'workout_logs') b
          WHERE workout_logs.uuid = b.row_uuid AND b.audience IS NOT NULL`);
      }
    }
  },
};
