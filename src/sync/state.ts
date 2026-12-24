import { openDatabase } from '@/db/client';
import type { Tx } from '@/db/write';
import { EMPTY_CURSOR, type TableCursor } from './cursor';
import type { SyncStatus, SyncTable } from './types';

const KEYS = {
  lastPullAt: 'sync_last_pull_at',
  lastPushAt: 'sync_last_push_at',
  cursor: 'sync_cursor',
  status: 'sync_status',
  lastError: 'sync_last_error',
} as const;

/** Workouts to put back after a delete that never saw them finished (keep-finished.ts). */
export const KEEP_FINISHED_KEY = 'sync_keep_finished';

const TABLE_CURSOR_PREFIX = 'sync_cursor:';

/** Goes up with every wipe, so a sync that started before one can tell. */
let _epoch = 0;

export function syncEpoch(): number {
  return _epoch;
}

/** The phone was signed out, switched or reset while a sync was running. */
export class SyncStaleError extends Error {
  constructor() {
    super('Sync stopped: this phone was signed out or switched accounts');
    this.name = 'SyncStaleError';
  }
}

/**
 * Throws unless local data still belongs to `userId` and was not wiped since
 * `epoch`. Inside a transaction the read comes first: a wipe that commits
 * after it makes the transaction's own writes fail, one before it is seen here.
 */
export async function assertSyncOwner(userId: string, epoch: number): Promise<void> {
  const db = await openDatabase();
  const row = await db.getFirstAsync<{ value: string }>("SELECT value FROM schema_meta WHERE key = 'owner_user_id'");
  if (row?.value !== userId || epoch !== _epoch) throw new SyncStaleError();
}

export async function getMeta(key: string): Promise<string | null> {
  const db = await openDatabase();
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM schema_meta WHERE key = ?',
    key,
  );
  return row?.value ?? null;
}

export async function setMeta(key: string, value: string): Promise<void> {
  const db = await openDatabase();
  await db.runAsync(
    'INSERT INTO schema_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    key,
    value,
  );
}

export async function getSyncStatus(): Promise<SyncStatus> {
  const [lastPull, lastPush, cursor, status, lastError] = await Promise.all([
    getMeta(KEYS.lastPullAt),
    getMeta(KEYS.lastPushAt),
    getMeta(KEYS.cursor),
    getMeta(KEYS.status),
    getMeta(KEYS.lastError),
  ]);
  return {
    lastPullAt: lastPull ? Number(lastPull) : null,
    lastPushAt: lastPush ? Number(lastPush) : null,
    cursor: cursor ? Number(cursor) : 0,
    status: (status as SyncStatus['status']) || 'idle',
    lastError: lastError || null,
  };
}

export async function setSyncStatus(
  patch: Partial<Pick<SyncStatus, 'status' | 'lastError' | 'lastPullAt' | 'lastPushAt' | 'cursor'>>,
): Promise<void> {
  if (patch.status !== undefined) await setMeta(KEYS.status, patch.status);
  if (patch.lastError !== undefined) await setMeta(KEYS.lastError, patch.lastError ?? '');
  if (patch.lastPullAt !== undefined) await setMeta(KEYS.lastPullAt, String(patch.lastPullAt));
  if (patch.lastPushAt !== undefined) await setMeta(KEYS.lastPushAt, String(patch.lastPushAt));
  if (patch.cursor !== undefined) await setMeta(KEYS.cursor, String(patch.cursor));
}

/** Pass the `mutate()` tx to wipe sync state atomically with a data reset. */
export async function resetSyncState(tx?: Tx): Promise<void> {
  _epoch++;
  const db = tx ?? (await openDatabase());
  for (const key of [...Object.values(KEYS), KEEP_FINISHED_KEY]) {
    await db.runAsync('DELETE FROM schema_meta WHERE key = ?', key);
  }
  await db.runAsync('DELETE FROM schema_meta WHERE key LIKE ?', `${TABLE_CURSOR_PREFIX}%`);
  await db.runAsync('DELETE FROM sync_base');
}

function parseCursor(raw: string | null): TableCursor | null {
  if (!raw) return null;
  try {
    const c = JSON.parse(raw) as Partial<TableCursor>;
    return {
      ts: typeof c.ts === 'string' ? c.ts : null,
      id: typeof c.id === 'string' ? c.id : null,
      retry: c.retry && typeof c.retry === 'object' ? c.retry : {},
      ...(c.by === 'synced_at' ? { by: c.by } : {}),
    };
  } catch {
    return null;
  }
}

/**
 * Per-table pull cursors (#140). First call after upgrade seeds every table
 * from the old shared ms cursor (id = null → inclusive `>=` fetch, harmless
 * re-apply) and deletes it, so a table added later starts from zero instead
 * of inheriting a position it never pulled to.
 */
export async function getTableCursors(
  tables: readonly SyncTable[],
): Promise<Record<string, TableCursor>> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<{ key: string; value: string }>(
    'SELECT key, value FROM schema_meta WHERE key LIKE ?',
    `${TABLE_CURSOR_PREFIX}%`,
  );
  const out: Record<string, TableCursor> = {};
  for (const r of rows) {
    const c = parseCursor(r.value);
    if (c) out[r.key.slice(TABLE_CURSOR_PREFIX.length)] = c;
  }

  const legacy = Number(await getMeta(KEYS.cursor));
  if (Number.isFinite(legacy) && legacy > 0) {
    const seed: TableCursor = { ...EMPTY_CURSOR, ts: new Date(legacy).toISOString() };
    for (const t of tables) {
      if (out[t]) continue;
      out[t] = seed;
      await setTableCursor(t, seed);
    }
    await db.runAsync('DELETE FROM schema_meta WHERE key = ?', KEYS.cursor);
  }

  for (const t of tables) out[t] ??= EMPTY_CURSOR;
  return out;
}

export async function setTableCursor(table: SyncTable, cursor: TableCursor): Promise<void> {
  await setMeta(`${TABLE_CURSOR_PREFIX}${table}`, JSON.stringify(cursor));
}

/** Ask the next pull for these rows by id, wherever its position is. */
export async function refetchRows(table: SyncTable, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const cursor = parseCursor(await getMeta(`${TABLE_CURSOR_PREFIX}${table}`)) ?? EMPTY_CURSOR;
  await setTableCursor(table, { ...cursor, retry: { ...Object.fromEntries(ids.map((id) => [id, 0])), ...cursor.retry } });
}
