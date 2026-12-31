import type { SQLiteDatabase } from 'expo-sqlite';

import { hasTable } from './helpers';
import type { Migration } from './types';

/**
 * Meals (contracts/nutrition/meals.ts), synced: Claude adds them on the server,
 * this phone writes them to the health store. The `health_` columns belong
 * to this phone and never leave it: which version of the meal the health store
 * has (its updated_at), the ids of the records that are there, and the last
 * version number used for them, which only goes up. Fresh
 * installs build the table from here too (schema.ts spreads the DDL).
 */
export const MEALS_DDL = [
  `CREATE TABLE IF NOT EXISTS meal_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    uuid TEXT NOT NULL,
    meal_type TEXT NOT NULL,
    eaten_at INTEGER NOT NULL,
    items TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL DEFAULT 0,
    deleted_at INTEGER,
    health_version INTEGER NOT NULL DEFAULT 0,
    health_keys TEXT NOT NULL DEFAULT '[]',
    health_sent INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_meal_logs_uuid ON meal_logs(uuid)`,
  `CREATE INDEX IF NOT EXISTS idx_meal_logs_eaten ON meal_logs(eaten_at DESC)`,
];

export const migration036: Migration = {
  version: 36,
  name: 'meals',
  async up(db: SQLiteDatabase) {
    if (!(await hasTable(db, 'meal_logs'))) {
      for (const stmt of MEALS_DDL) await db.execAsync(stmt);
    }
  },
};
