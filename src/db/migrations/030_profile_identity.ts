import type { SQLiteDatabase } from 'expo-sqlite';

import { hasColumn } from './helpers';
import type { Migration } from './types';

/**
 * Profile identity and visibility (docs/decisions/PROFILE.md): @handle
 * (server-claimed, mirrored here), bio, local banner file, account
 * visibility, per-section visibility JSON and pinned lifts (exercise uuids
 * or seed ids, JSON array).
 */
const COLUMNS: [string, string][] = [
  ['handle', 'TEXT'],
  ['bio', "TEXT NOT NULL DEFAULT ''"],
  ['banner_url', 'TEXT'],
  ['account_visibility', "TEXT NOT NULL DEFAULT 'private'"],
  ['visibility', "TEXT NOT NULL DEFAULT '{}'"],
  ['pinned_lifts', "TEXT NOT NULL DEFAULT '[]'"],
];

export const migration030: Migration = {
  version: 30,
  name: 'profile_identity',
  async up(db: SQLiteDatabase) {
    for (const [col, type] of COLUMNS) {
      if (!(await hasColumn(db, 'user_profile', col))) {
        await db.execAsync(`ALTER TABLE user_profile ADD COLUMN ${col} ${type}`);
      }
    }
  },
};
