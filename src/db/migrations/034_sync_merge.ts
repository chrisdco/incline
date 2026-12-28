import type { SQLiteDatabase } from 'expo-sqlite';

import { hasColumn } from './helpers';
import type { Migration } from './types';

/**
 * Field-level sync merge (docs/decisions/SYNC-MERGE.md): the last version of
 * each row the server gave this phone, and per queued edit which columns it
 * changed. Clearing the pull positions reads every table once more, which fills
 * `sync_base`; until then edits upload whole rows, as before.
 */
export const SYNC_BASE_DDL = `CREATE TABLE IF NOT EXISTS sync_base (
    table_name TEXT NOT NULL,
    row_uuid TEXT NOT NULL,
    row TEXT NOT NULL,
    PRIMARY KEY (table_name, row_uuid)
  ) WITHOUT ROWID`;

export const migration034: Migration = {
  version: 34,
  name: 'sync_merge',
  async up(db: SQLiteDatabase) {
    await db.execAsync(SYNC_BASE_DDL);
    if (!(await hasColumn(db, 'sync_outbox', 'fields'))) {
      await db.execAsync('ALTER TABLE sync_outbox ADD COLUMN fields TEXT');
    }
    await db.runAsync("DELETE FROM schema_meta WHERE key LIKE 'sync_cursor%'");
  },
};
