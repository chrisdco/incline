import type { SQLiteDatabase } from 'expo-sqlite';

import type { Migration } from './types';

/**
 * A coach's suggestions as this phone knows them (src/contracts/people/suggestions.ts),
 * so one can be read and applied without a connection. The server's copy wins,
 * except while `waiting` holds something this phone did and hasn't sent.
 */
export const COACH_SUGGESTIONS_DDL = [
  `CREATE TABLE IF NOT EXISTS coach_suggestions (
    id TEXT PRIMARY KEY,
    from_name TEXT NOT NULL,
    target TEXT NOT NULL,
    title TEXT NOT NULL,
    reason TEXT NOT NULL,
    body TEXT NOT NULL,
    total INTEGER NOT NULL,
    status TEXT NOT NULL,
    taken INTEGER NOT NULL DEFAULT 0,
    answer TEXT,
    seen INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    waiting TEXT,
    changed_at INTEGER NOT NULL DEFAULT 0
  )`,
];

export const migration038: Migration = {
  version: 38,
  name: 'coach_suggestions',
  async up(db: SQLiteDatabase) {
    for (const stmt of COACH_SUGGESTIONS_DDL) await db.execAsync(stmt);
  },
};
