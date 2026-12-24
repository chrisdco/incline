import { openDatabase } from '@/db/client';
import type { Tx } from '@/db/write';
import { planEdit, readSeen } from './merge';
import { isKnownSyncTable } from './tables';
import type { SyncOp, SyncTable } from './types';

export interface OutboxRow {
  id: number;
  tableName: SyncTable;
  rowUuid: string;
  op: SyncOp;
  payload: string | null;
  createdAt: number;
  attempts: number;
  /** Epoch ms before which a failed row is not retried (#139). 0 = due. */
  nextAttemptAt: number;
  /** Cloud column → when it was changed here (merge.ts). Null: queued by an older version, whole row. */
  fields: Record<string, number> | null;
}

const MAX_BACKOFF_MS = 60 * 60 * 1000;

/** Retry delay after the `attempts`-th failure: 30s, 1m, 2m … capped at 1h. */
export function pushBackoffMs(attempts: number): number {
  return Math.min(MAX_BACKOFF_MS, 30_000 * 2 ** Math.max(0, attempts - 1));
}

/**
 * Enqueue a mutation for later push. Coalesces duplicate pending rows for the
 * same uuid. Pass the `mutate()` tx so the enqueue commits (or rolls back)
 * with the row change it describes; failures always throw. A new edit clears
 * any backoff / dead-letter state the row had (#139).
 */
export async function enqueueSync(
  tableName: SyncTable,
  rowUuid: string,
  op: SyncOp,
  payload?: Record<string, unknown> | null,
  tx?: Tx,
  backFrom?: number,
): Promise<void> {
  await enqueueSyncMany(tableName, [{ rowUuid, op, payload: payload ?? null }], tx, backFrom);
}

const ENQUEUE_CHUNK = 100;

/** The same for many different rows of one table, in a few statements instead of two per row. */
export async function enqueueSyncMany(
  tableName: SyncTable,
  edits: { rowUuid: string; op: SyncOp; payload: Record<string, unknown> | null }[],
  tx?: Tx,
  backFrom?: number,
): Promise<void> {
  // Untyped callers (JSON, casts) must not plant rows push can never send.
  if (!isKnownSyncTable(tableName)) throw new Error(`enqueueSync: unknown sync table ${String(tableName)}`);
  const db = tx ?? (await openDatabase());
  const now = Date.now();
  const seen = await readSeen(db, tableName, edits.map((e) => e.rowUuid));
  const rows = edits.flatMap((e) => {
    const edit = planEdit(seen.get(e.rowUuid), tableName, e.rowUuid, e.op, e.payload, backFrom);
    return edit ? [[tableName, e.rowUuid, edit.op, edit.payload, edit.fields ? JSON.stringify(edit.fields) : null, now]] : [];
  });

  // Single-statement coalesce. The old DELETE + bare INSERT pair could lose
  // the mutation on a kill between statements (local row already bumped, so
  // pull LWW would never repair it). Requires the UNIQUE index created in
  // schema.ts / ensure-sync-schema.ts. Atomic alone and safe inside a
  // mutate() transaction (no nesting involved).
  for (let i = 0; i < rows.length; i += ENQUEUE_CHUNK) {
    const chunk = rows.slice(i, i + ENQUEUE_CHUNK);
    await db.runAsync(
      `INSERT INTO sync_outbox (table_name, row_uuid, op, payload, fields, created_at, attempts, next_attempt_at)
       VALUES ${chunk.map(() => '(?, ?, ?, ?, ?, ?, 0, 0)').join(', ')}
       ON CONFLICT(table_name, row_uuid)
       DO UPDATE SET op = excluded.op, payload = excluded.payload, fields = excluded.fields, created_at = excluded.created_at,
                     attempts = 0, next_attempt_at = 0`,
      ...chunk.flat(),
    );
  }
}

interface OutboxDbRow {
  id: number;
  table_name: string;
  row_uuid: string;
  op: string;
  payload: string | null;
  created_at: number;
  attempts: number;
  next_attempt_at: number | null;
  fields: string | null;
}

function mapOutboxRow(r: OutboxDbRow): OutboxRow {
  return {
    id: r.id,
    tableName: r.table_name as SyncTable,
    rowUuid: r.row_uuid,
    op: r.op as SyncOp,
    payload: r.payload,
    createdAt: r.created_at,
    attempts: r.attempts,
    nextAttemptAt: r.next_attempt_at ?? 0,
    fields: r.fields ? (JSON.parse(r.fields) as Record<string, number>) : null,
  };
}

export async function listOutbox(limit = 100): Promise<OutboxRow[]> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<OutboxDbRow>(
    'SELECT * FROM sync_outbox ORDER BY id ASC LIMIT ?',
    limit,
  );
  return rows.map(mapOutboxRow);
}

/**
 * One keyset page of a table's pushable rows (id > afterId, attempts below
 * the dead-letter threshold, backoff elapsed). A retry time further away than
 * the longest delay was set by a clock that has been put right since: due now. Keyset, not OFFSET, so rows
 * that fail and stay behind never get re-read within the same run.
 */
export async function listPushableOutbox(
  tableName: SyncTable,
  opts: { afterId: number; maxAttempts: number; limit: number; now?: number },
): Promise<OutboxRow[]> {
  const db = await openDatabase();
  const now = opts.now ?? Date.now();
  const rows = await db.getAllAsync<OutboxDbRow>(
    `SELECT * FROM sync_outbox
     WHERE table_name = ? AND id > ? AND attempts < ? AND (next_attempt_at <= ? OR next_attempt_at > ?)
     ORDER BY id ASC LIMIT ?`,
    tableName,
    opts.afterId,
    opts.maxAttempts,
    now,
    now + MAX_BACKOFF_MS,
    opts.limit,
  );
  return rows.map(mapOutboxRow);
}

/** Rows parked at/after the attempt threshold. A new edit resets attempts (see enqueueSync). */
export async function quarantinedOutboxCount(maxAttempts: number): Promise<number> {
  const db = await openDatabase();
  const row = await db.getFirstAsync<{ c: number }>(
    'SELECT COUNT(*) as c FROM sync_outbox WHERE attempts >= ?',
    maxAttempts,
  );
  return row?.c ?? 0;
}

/** Park rows for tables this build cannot push, instead of retrying them forever (#139). */
export async function quarantineUnknownTables(
  known: readonly string[],
  maxAttempts: number,
): Promise<void> {
  const db = await openDatabase();
  await db.runAsync(
    `UPDATE sync_outbox SET attempts = ?
     WHERE attempts < ? AND table_name NOT IN (${known.map(() => '?').join(', ')})`,
    maxAttempts,
    maxAttempts,
    ...known,
  );
}

/**
 * Ack a pushed row — only if it still holds the payload that was pushed.
 * `enqueueSync` coalesces in place (same id), so an edit landing while the
 * push is in flight rewrites this row; deleting by id alone would drop that
 * newer mutation unpushed (local updated_at is newer, so pull never repairs
 * it). A changed row survives and goes out on the next run.
 */
export async function removeOutbox(
  item: Pick<OutboxRow, 'id' | 'op' | 'payload' | 'createdAt'>,
): Promise<void> {
  const db = await openDatabase();
  await db.runAsync(
    'DELETE FROM sync_outbox WHERE id = ? AND op = ? AND payload IS ? AND created_at = ?',
    item.id,
    item.op,
    item.payload,
    item.createdAt,
  );
}

/**
 * Count a failed push against the row and back it off (pushBackoffMs) — same
 * match as removeOutbox, so an edit that coalesced in mid-push starts fresh
 * instead of inheriting the failure (and never gets dead-lettered for the old
 * payload's error). Returns false when the row changed and was left alone.
 */
export async function bumpOutboxAttempt(
  item: Pick<OutboxRow, 'id' | 'op' | 'payload' | 'createdAt' | 'attempts'>,
  now = Date.now(),
): Promise<boolean> {
  const db = await openDatabase();
  const res = await db.runAsync(
    `UPDATE sync_outbox SET attempts = attempts + 1, next_attempt_at = ?
     WHERE id = ? AND op = ? AND payload IS ? AND created_at = ?`,
    now + pushBackoffMs(item.attempts + 1),
    item.id,
    item.op,
    item.payload,
    item.createdAt,
  );
  return res.changes > 0;
}

export async function clearOutbox(tx?: Tx): Promise<void> {
  const db = tx ?? (await openDatabase());
  await db.execAsync('DELETE FROM sync_outbox');
}

export async function outboxCount(): Promise<number> {
  const db = await openDatabase();
  const row = await db.getFirstAsync<{ c: number }>('SELECT COUNT(*) as c FROM sync_outbox');
  return row?.c ?? 0;
}
