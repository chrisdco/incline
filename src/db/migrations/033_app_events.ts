import type { SQLiteDatabase } from 'expo-sqlite';

import type { Migration } from './types';

/**
 * Local event log (contracts/telemetry/events.ts): a few product events and
 * the user's feedback, uploaded in batches and kept 30 days. Local first so
 * nothing is lost offline; `sent_at` marks what reached the cloud.
 */
export const APP_EVENTS_DDL = [
  `CREATE TABLE IF NOT EXISTS app_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    uuid TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    props TEXT NOT NULL DEFAULT '{}',
    screen TEXT,
    at INTEGER NOT NULL,
    sent_at INTEGER
  )`,
  `CREATE INDEX IF NOT EXISTS idx_app_events_unsent ON app_events(sent_at, id)`,
];

export const migration033: Migration = {
  version: 33,
  name: 'app_events',
  async up(db: SQLiteDatabase) {
    for (const sql of APP_EVENTS_DDL) await db.execAsync(sql);
  },
};
