/**
 * Per-table paged pull (#140).
 *
 * Each table keeps its own (synced_at, id) cursor and pages until the
 * server returns a short page, so a big restore lands in one run. Every page
 * is applied in one SQLite transaction (the caller's `applyPage`) and the
 * cursor is saved right after, so a kill mid-restore resumes from the last
 * whole page. Blocked rows are re-fetched by id on later runs instead of
 * pinning the cursor.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

import { foldPage, retryDue, settleRetries, type ApplyStatus, type TableCursor } from './cursor';
import type { SyncTable } from './types';

export const PULL_PAGE = 500;
/** Ids go in the URL, and servers refuse a long one (about 400 ids). */
const RETRY_FETCH_CHUNK = 100;

export interface PullSpec {
  table: SyncTable;
  cloud: string;
  idCol: string;
  /** Reads as empty on a server that doesn't have the table yet. */
  optional?: boolean;
}

export type RemoteRow = Record<string, unknown>;

export interface PullSource {
  /** Rows strictly after the cursor, ordered (synced_at, idCol), at most `limit`. */
  fetchPage(spec: PullSpec, cursor: TableCursor, limit: number): Promise<RemoteRow[]>;
  fetchByIds(spec: PullSpec, ids: string[]): Promise<RemoteRow[]>;
}

export type ApplyPage = (table: SyncTable, rows: RemoteRow[]) => Promise<ApplyStatus[]>;

function rowKey(spec: PullSpec, row: RemoteRow): { ts: string; id: string; by?: 'synced_at' } {
  const id = String(row[spec.idCol] ?? '');
  if (typeof row.synced_at === 'string') return { ts: row.synced_at, id, by: 'synced_at' };
  return { ts: String(row.updated_at ?? ''), id };
}

export async function pullTable(
  spec: PullSpec,
  start: TableCursor,
  source: PullSource,
  applyPage: ApplyPage,
  save: (cursor: TableCursor) => Promise<void>,
): Promise<TableCursor> {
  let cursor = start;

  const parked = Object.entries(cursor.retry);
  if (parked.length > 0) {
    const retryIds = parked.filter(([, tries]) => retryDue(tries)).map(([id]) => id);
    const results: { id: string; status: ApplyStatus }[] = [];
    for (let i = 0; i < retryIds.length; i += RETRY_FETCH_CHUNK) {
      const rows = await source.fetchByIds(spec, retryIds.slice(i, i + RETRY_FETCH_CHUNK));
      if (rows.length === 0) continue;
      const statuses = await applyPage(spec.table, rows);
      rows.forEach((row, j) => results.push({ id: rowKey(spec, row).id, status: statuses[j] }));
    }
    cursor = settleRetries(cursor, results);
    await save(cursor);
  }

  for (;;) {
    const rows = await source.fetchPage(spec, cursor, PULL_PAGE);
    if (rows.length === 0) break;
    const statuses = await applyPage(spec.table, rows);
    cursor = foldPage(
      cursor,
      rows.map((row, j) => ({ ...rowKey(spec, row), status: statuses[j] })),
    );
    await save(cursor);
    if (rows.length < PULL_PAGE) break;
  }

  return cursor;
}

/**
 * Ask for every table's first page at once. Applying stays one table at a
 * time in PULL_TABLES order (parents before children); only the waiting
 * overlaps. A launch with nothing new used to be one round trip per table
 * back to back (16+), so a slow connection turned it into a minute (Nov 2026).
 * A child row whose parent lands in the same run but later is parked as
 * blocked and retried, the same as any out-of-order row.
 */
export function prefetchFirstPages(
  source: PullSource,
  starts: { spec: PullSpec; cursor: TableCursor }[],
): PullSource {
  const first = new Map<string, Promise<RemoteRow[]>>();
  for (const { spec, cursor } of starts) {
    const page = source.fetchPage(spec, cursor, PULL_PAGE);
    // Surfaced when pullTable awaits it; never an unhandled rejection if an
    // earlier table already failed the run.
    page.catch(() => {});
    first.set(spec.table, page);
  }
  return {
    fetchPage(spec, cursor, limit) {
      const page = first.get(spec.table);
      if (page && limit === PULL_PAGE) {
        first.delete(spec.table);
        return page;
      }
      return source.fetchPage(spec, cursor, limit);
    },
    fetchByIds: (spec, ids) => source.fetchByIds(spec, ids),
  };
}

/** PostgREST logic-tree value: quoted so ':', '.', '+' in timestamps parse as data. */
function q(v: string): string {
  return `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/** Tuple filter for "strictly after (ts, id)"; id null = seeded from the legacy ms cursor (inclusive). */
export function cursorFilter(spec: PullSpec, cursor: TableCursor): string | null {
  if (!cursor.ts) return null;
  const col = cursor.by ?? 'updated_at';
  if (cursor.id == null) return `${col}.gte.${q(cursor.ts)}`;
  return `${col}.gt.${q(cursor.ts)},and(${col}.eq.${q(cursor.ts)},${spec.idCol}.gt.${q(cursor.id)})`;
}

/** Postgres "undefined column": a server without synced_at yet (sync-schema.sql not re-run). */
const UNDEFINED_COLUMN = '42703';
/** No such table: Postgres' own code, and PostgREST's when it isn't in its schema cache. */
const UNDEFINED_TABLE = new Set(['42P01', 'PGRST205']);

export function supabasePullSource(client: SupabaseClient, userId: string): PullSource {
  const page = async (spec: PullSpec, by: 'synced_at' | undefined, cursor: TableCursor, limit: number) => {
    let query = client.from(spec.cloud).select('*').eq('user_id', userId);
    // A cursor kept in the other column's terms means nothing here: read the
    // table again from the start. Once per table; rows apply by last write.
    const filter = cursor.by === by ? cursorFilter(spec, cursor) : null;
    if (filter) query = query.or(filter);
    return query
      .order(by ?? 'updated_at', { ascending: true })
      .order(spec.idCol, { ascending: true })
      .limit(limit);
  };
  return {
    async fetchPage(spec, cursor, limit) {
      let { data, error } = await page(spec, 'synced_at', cursor, limit);
      if (error?.code === UNDEFINED_COLUMN) ({ data, error } = await page(spec, undefined, cursor, limit));
      if (error && spec.optional && UNDEFINED_TABLE.has(error.code)) return [];
      if (error) throw error;
      return (data ?? []) as RemoteRow[];
    },
    async fetchByIds(spec, ids) {
      const out: RemoteRow[] = [];
      for (let i = 0; i < ids.length; i += RETRY_FETCH_CHUNK) {
        const { data, error } = await client
          .from(spec.cloud)
          .select('*')
          .eq('user_id', userId)
          .in(spec.idCol, ids.slice(i, i + RETRY_FETCH_CHUNK));
        if (error) throw error;
        out.push(...((data ?? []) as RemoteRow[]));
      }
      return out;
    },
  };
}
