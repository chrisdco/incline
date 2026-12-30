import type { SQLiteDatabase } from 'expo-sqlite';

import { hasTable } from './helpers';
import type { Migration } from './types';

/** What the server's INTEGER column holds. */
const MAX = 2_147_483_647;
const fit = (value: string) => `${value} % 1000000007`;

/**
 * Supersets linked before a new routine was first saved were numbered with the
 * time, which is too big for the server: that routine's exercises, and every
 * set trained with it, were refused and stayed only on this phone. The same
 * smaller number everywhere keeps each pair together, and what was refused
 * gets to try again.
 */
export const migration035: Migration = {
  version: 35,
  name: 'superset_numbers',
  async up(db: SQLiteDatabase) {
    for (const table of ['template_exercises', 'set_entries']) {
      await db.execAsync(`UPDATE ${table} SET superset_group = ${fit('superset_group')} WHERE superset_group > ${MAX}`);
    }
    if (!(await hasTable(db, 'sync_outbox'))) return;
    const waiting = "json_extract(payload, '$.superset_group')";
    await db.execAsync(`UPDATE sync_outbox SET payload = json_set(payload, '$.superset_group', ${fit(waiting)}), attempts = 0, next_attempt_at = 0
      WHERE table_name IN ('user_template_exercises', 'set_entries') AND json_valid(payload) AND ${waiting} > ${MAX}`);
  },
};
