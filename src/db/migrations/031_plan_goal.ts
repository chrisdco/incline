import type { SQLiteDatabase } from 'expo-sqlite';

import { hasColumn } from './helpers';
import type { Migration } from './types';

/**
 * What a plan is for (docs/decisions/PLANS.md §2, §12): training goal
 * (muscle / strength / general), optional body goal (gain / lose /
 * maintain) and up to three key lifts as JSON
 * (`[{ key: 'catalog:…' | 'custom:…', name, target? }]`). All nullable, so
 * existing plans keep working and read as "no goal set".
 */
const COLUMNS: [string, string][] = [
  ['goal', 'TEXT'],
  ['body_goal', 'TEXT'],
  ['key_lifts', "TEXT NOT NULL DEFAULT '[]'"],
];

export const migration031: Migration = {
  version: 31,
  name: 'plan_goal',
  async up(db: SQLiteDatabase) {
    for (const [col, type] of COLUMNS) {
      if (!(await hasColumn(db, 'programs', col))) {
        await db.execAsync(`ALTER TABLE programs ADD COLUMN ${col} ${type}`);
      }
    }
  },
};
