import type { SQLiteDatabase } from 'expo-sqlite';

import { hasColumn } from './helpers';
import type { Migration } from './types';

/**
 * Optional daily steps habit on a plan (PLANS.md §12 arcs: Season arc, Cut).
 * Null = no habit. Steps themselves come from Health Connect on the device.
 */
export const migration032: Migration = {
  version: 32,
  name: 'plan_steps',
  async up(db: SQLiteDatabase) {
    if (!(await hasColumn(db, 'programs', 'steps_goal'))) {
      await db.execAsync('ALTER TABLE programs ADD COLUMN steps_goal INTEGER');
    }
  },
};
