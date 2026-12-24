export type ApplyStatus = 'ok' | 'blocked';

/**
 * A blocked row is asked for on every sync this many times, then only on every
 * SLOW_RETRY_EVERYth. Never dropped: its exercise can arrive a day later with
 * the catalog, and until then the workout is missing sets on this phone.
 */
export const MAX_BLOCKED_RETRIES = 5;
export const SLOW_RETRY_EVERY = 10;

export function retryDue(tries: number): boolean {
  return tries < MAX_BLOCKED_RETRIES || tries % SLOW_RETRY_EVERY === 0;
}

/**
 * Per-table pull position (#140). `ts` is the server's own synced_at string
 * (never re-serialized from ms, so microsecond values cannot re-match
 * forever) and `id` breaks ties between rows sharing a timestamp. Blocked
 * rows (child whose parent is not local yet) go to `retry` — keyed by row id,
 * value = failed applies — instead of pinning the cursor, so one bad child
 * can no longer stall every row behind it.
 */
export interface TableCursor {
  ts: string | null;
  id: string | null;
  retry: Record<string, number>;
  /**
   * Set when `ts` is a `synced_at`, the server's time of the write. Without it
   * `ts` is an `updated_at` (an older build or server): the phone's time of the
   * edit, which a workout logged offline carries in from behind the cursor.
   */
  by?: 'synced_at';
}

export const EMPTY_CURSOR: TableCursor = { ts: null, id: null, retry: {} };

export interface AppliedRow {
  ts: string;
  id: string;
  status: ApplyStatus;
  /** `ts` is the row's synced_at (see TableCursor). */
  by?: 'synced_at';
}

/**
 * Advance past one page (rows in server order: updated_at, id). The cursor
 * always moves to the last row; blocked rows are parked for retry and rows
 * that now applied leave the retry set.
 */
export function foldPage(cursor: TableCursor, page: AppliedRow[]): TableCursor {
  if (page.length === 0) return cursor;
  const retry = { ...cursor.retry };
  for (const r of page) {
    if (r.status === 'blocked') retry[r.id] = (retry[r.id] ?? 0) + 1;
    else delete retry[r.id];
  }
  const last = page[page.length - 1];
  return { ts: last.ts, id: last.id, retry, ...(last.by ? { by: last.by } : {}) };
}

/**
 * Settle a re-fetch of the retry set. `results` holds the ids the server
 * still returned; an id it no longer returns (hard-deleted / moved past by a
 * newer page) leaves the set. Ids whose turn it was not only count up.
 */
export function settleRetries(
  cursor: TableCursor,
  results: { id: string; status: ApplyStatus }[],
): TableCursor {
  const retry: Record<string, number> = {};
  for (const [id, n] of Object.entries(cursor.retry)) if (!retryDue(n)) retry[id] = n + 1;
  for (const r of results) {
    if (r.status !== 'blocked' || cursor.retry[r.id] == null) continue;
    retry[r.id] = cursor.retry[r.id] + 1;
  }
  return { ...cursor, retry };
}
