import type { SQLiteDatabase } from 'expo-sqlite';

import { hasColumn, hasTable } from './helpers';
import type { Migration } from './types';

/**
 * Who sees one workout (docs/decisions/FRIENDS.md): 'everyone', 'followers',
 * 'only_me', or null for what Privacy says. On the workout itself, so a choice
 * made offline is never sent after the workout.
 */
export const migration035: Migration = {
  version: 35,
  name: 'workout_audience',
  async up(db: SQLiteDatabase) {
    if ((await hasTable(db, 'workout_logs')) && !(await hasColumn(db, 'workout_logs', 'audience'))) {
      await db.execAsync('ALTER TABLE workout_logs ADD COLUMN audience TEXT');
    }
  },
};
