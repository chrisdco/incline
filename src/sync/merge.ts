/**
 * Field-level merge for synced rows (#143, docs/decisions/SYNC-MERGE.md).
 *
 * The phone keeps the last version of each row it got from the server
 * (`sync_base`). A queued edit records which columns it really changed and when
 * (`sync_outbox.fields`), so two phones that change different things on the same
 * row both keep their change. The server compares column by column
 * (`sync_push`, `changed`), and its answer is final: a pulled row replaces the
 * local one except for columns with a queued edit that is newer.
 */
import { openDatabase } from '@/db/client';
import type { Tx } from '@/db/write';
import { buildPushOp, isoToMs, msToIso, type PushOp } from './mappers';
import type { SyncOp, SyncTable } from './types';

/** Cloud column → when this phone changed it (epoch ms). */
export type FieldTimes = Record<string, number>;
type CloudRow = Record<string, unknown>;

/** One row per person: the local key differs per phone, the row is the same. */
const SINGLETONS: readonly SyncTable[] = ['profiles', 'user_active_program', 'user_preferences'];

/** Never merged: identity and bookkeeping. */
const META = new Set(['id', 'user_id', 'updated_at', 'synced_at', 'field_times']);

/**
 * Columns that only make sense together: half from one phone and half from
 * another would be something nobody chose (a plan pointing at two programs,
 * pound plates on a kilo bar). The server has the same list (stamp_synced_at).
 */
export const TOGETHER: Partial<Record<SyncTable, string[][]>> = {
  user_template_exercises: [
    ['ref_type', 'catalog_external_id', 'user_exercise_id'],
    ['target_reps_min', 'target_reps_max'],
  ],
  user_program_workouts: [['ref_type', 'user_template_id', 'seed_template_id'], ['week', 'day']],
  workout_logs: [['started_at', 'ended_at', 'duration_seconds']],
  set_entries: [['ref_type', 'catalog_external_id', 'user_exercise_id']],
  bodyweight_entries: [['weight', 'unit']],
  body_measurements: [['metric', 'value', 'unit']],
  gyms: [['unit', 'bar_weight', 'plates']],
  coach_memory: [['kind', 'text', 'source', 'source_ref', 'confidence', 'status', 'expires_at']],
  progression_decisions: [[
    'exercise_ref', 'exercise_name', 'remedy', 'params', 'status', 'source', 'rationale', 'rule_version', 'resume_after_sessions', 'resolved_at',
  ]],
  user_active_program: [['custom_program_id', 'seed_program_id', 'started_at', 'starts_on', 'adjustments', 'deleted_at']],
};

export function baseKey(table: SyncTable, rowUuid: string): string {
  return SINGLETONS.includes(table) ? 'self' : rowUuid;
}

function canonical(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonical);
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, canonical(x)]));
  }
  return v;
}

/** Equal as data: the server writes "+00:00" where the phone writes "Z", and sorts JSON keys its own way. */
function same(column: string, a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null || b == null) return a == null && b == null;
  if (column.endsWith('_at')) return isoToMs(String(a)) === isoToMs(String(b));
  if (typeof a === 'object' || typeof b === 'object') return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
  return typeof a === typeof b ? false : String(a) === String(b);
}

function parse<T>(raw: string | null | undefined): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/** Unreadable payloads merge like before: whole row. Push reports them. */
function cloudRow(table: SyncTable, item: { rowUuid: string; op: SyncOp; payload: string | null }): CloudRow | null {
  try {
    return buildPushOp(table, item, '').row;
  } catch {
    return null;
  }
}

export interface QueuedEdit {
  op: SyncOp;
  payload: string | null;
  fields: FieldTimes | null;
}

/** What this phone already knows about a row: the edit waiting to go up, and the server's version (JSON). */
export interface SeenRow {
  op: SyncOp | null;
  payload: string | null;
  fields: string | null;
  base: string | null;
}

/** By row uuid. Rows with nothing waiting and no server version are absent. */
export async function readSeen(db: Pick<Tx, 'getAllAsync'>, table: SyncTable, rowUuids: string[]): Promise<Map<string, SeenRow>> {
  const out = new Map<string, SeenRow>();
  for (let i = 0; i < rowUuids.length; i += CHUNK) {
    const ids = rowUuids.slice(i, i + CHUNK);
    const list = ids.map(() => '(?, ?)').join(', ');
    const rows = await db.getAllAsync<SeenRow & { row_uuid: string }>(
      `WITH asked(row_uuid, base_uuid) AS (VALUES ${list})
       SELECT a.row_uuid, o.op, o.payload, o.fields, b.row AS base FROM asked a
       LEFT JOIN sync_outbox o ON o.table_name = ? AND o.row_uuid = a.row_uuid
       LEFT JOIN sync_base b ON b.table_name = ? AND b.row_uuid = a.base_uuid
       WHERE o.op IS NOT NULL OR b.row IS NOT NULL`,
      ...ids.flatMap((id) => [id, baseKey(table, id)]), table, table,
    );
    for (const { row_uuid, ...seen } of rows) out.set(row_uuid, seen);
  }
  return out;
}

/**
 * What to queue for a local edit: which columns it changed, and a time that is
 * always after everything this phone had already seen on the row, however wrong
 * its clock is. Null = nothing the server doesn't know. `backFrom`: brought back
 * from a delete made then, which may still be on its way for this row, so "not
 * deleted" counts as changed even though this phone never saw it otherwise.
 */
export function planEdit(
  seen: SeenRow | undefined,
  table: SyncTable,
  rowUuid: string,
  op: SyncOp,
  payload: Record<string, unknown> | null,
  backFrom?: number,
): QueuedEdit | null {
  const plain: QueuedEdit = { op, payload: payload ? JSON.stringify(payload) : null, fields: null };
  const next = cloudRow(table, { rowUuid, op, payload: plain.payload });
  if (!payload || !next) return plain;

  const base = parse<CloudRow>(seen?.base);
  const queued = seen?.op ? cloudRow(table, { rowUuid, op: seen.op, payload: seen.payload }) : null;
  const queuedAt = queued ? (isoToMs(queued.updated_at as string) ?? 0) : 0;
  const queuedFields: FieldTimes = !queued
    ? {}
    : (parse<FieldTimes>(seen?.fields) ?? Object.fromEntries(Object.keys(queued).filter((c) => !META.has(c)).map((c) => [c, queuedAt])));

  const now = typeof payload.updated_at === 'number' ? payload.updated_at : Date.now();
  const at = Math.max(now, base ? (isoToMs(base.updated_at as string) ?? 0) + 1 : 0, queued ? queuedAt + 1 : 0, backFrom == null ? 0 : Math.max(Date.now(), backFrom + 1));
  const fields: FieldTimes = { ...queuedFields };
  let changed = false;
  for (const [column, value] of Object.entries(next)) {
    if (META.has(column) || value === undefined || (column === 'created_at' && base)) continue;
    const settled = column in queuedFields
      ? queued != null && column in queued && same(column, queued[column], value)
      : base != null && same(column, base[column], value);
    if (settled && !(backFrom != null && column === 'deleted_at')) continue;
    fields[column] = at;
    changed = true;
  }
  if (!changed && !queued) return null;
  for (const group of TOGETHER[table] ?? []) {
    const newest = Math.max(...group.map((c) => fields[c] ?? 0));
    if (newest > 0) for (const c of group) fields[c] = newest;
  }
  // Edits still waiting go along with the delete. Dropped, they would be gone
  // for good: the next download has the old values, and so would an undo.
  const carries = op === 'delete' && base != null && seen?.op === 'upsert' && !SINGLETONS.includes(table)
    && Object.keys(queuedFields).some((c) => c !== 'deleted_at');
  if (carries) {
    op = 'upsert';
    payload = { ...parse<Record<string, unknown>>(seen.payload), ...payload };
  }
  return { op, payload: JSON.stringify({ ...payload, updated_at: changed ? at : Math.max(now, queuedAt) }), fields };
}

/**
 * Turn a queued edit into what goes to the server. Columns this phone did not
 * change are sent as the server last gave them, so a server that doesn't know
 * `changed` yet is not told an old value as if it were new.
 */
export function mergeOp(op: PushOp, fields: FieldTimes | null, base: CloudRow | null): PushOp {
  if (!fields) return op;
  const row: CloudRow = {};
  const changed: Record<string, string> = {};
  for (const [column, value] of Object.entries(op.row)) {
    if (!META.has(column) && !(column in fields) && base && column in base) row[column] = base[column];
    else row[column] = value;
    if (column in fields) changed[column] = msToIso(fields[column])!;
  }
  const after = base ? (isoToMs(base.updated_at as string) ?? 0) + 1 : 0;
  row.updated_at = msToIso(Math.max(isoToMs(op.row.updated_at as string) ?? 0, after));
  return { ...op, row, changed };
}

const CHUNK = 200;

export async function readBases(table: SyncTable, rowUuids: string[]): Promise<Map<string, CloudRow>> {
  const db = await openDatabase();
  const out = new Map<string, CloudRow>();
  for (let i = 0; i < rowUuids.length; i += CHUNK) {
    const keys = rowUuids.slice(i, i + CHUNK).map((id) => baseKey(table, id));
    const rows = await db.getAllAsync<{ row_uuid: string; row: string }>(
      `SELECT row_uuid, row FROM sync_base WHERE table_name = ? AND row_uuid IN (${keys.map(() => '?').join(',')})`,
      table, ...keys,
    );
    for (const r of rows) {
      const row = parse<CloudRow>(r.row);
      if (row) out.set(r.row_uuid, row);
    }
  }
  return out;
}

/** Remember what the server holds now. */
export async function saveBases(table: SyncTable, rows: [rowUuid: string, row: CloudRow][]): Promise<void> {
  const db = await openDatabase();
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK);
    await db.runAsync(
      `INSERT INTO sync_base (table_name, row_uuid, row) VALUES ${chunk.map(() => '(?, ?, ?)').join(', ')}
       ON CONFLICT(table_name, row_uuid) DO UPDATE SET row = excluded.row`,
      ...chunk.flatMap(([id, row]) => {
        const { id: _id, user_id: _user, synced_at: _synced, field_times: _times, ...rest } = row;
        return [table, baseKey(table, id), JSON.stringify(rest)];
      }),
    );
  }
}

/** The base after the server accepted a push: what it was, plus what we changed. */
export function acceptedBase(op: PushOp, base: CloudRow | null): CloudRow {
  if (!op.changed || !base) return { ...base, ...op.row };
  const mine = Object.fromEntries(Object.entries(op.row).filter(([c]) => c in op.changed! || c === 'updated_at'));
  return { ...base, ...mine };
}

interface PendingRow {
  id: number;
  rowUuid: string;
  op: SyncOp;
  payload: string | null;
  fields: FieldTimes | null;
}

/** Edits on these rows that have not reached the server, by base key. */
export async function readPending(table: SyncTable, rowUuids: string[]): Promise<Map<string, PendingRow>> {
  const db = await openDatabase();
  const out = new Map<string, PendingRow>();
  const one = SINGLETONS.includes(table);
  for (let i = 0; i < rowUuids.length; i += CHUNK) {
    const ids = one ? [] : rowUuids.slice(i, i + CHUNK);
    const rows = await db.getAllAsync<{ id: number; row_uuid: string; op: SyncOp; payload: string | null; fields: string | null }>(
      `SELECT id, row_uuid, op, payload, fields FROM sync_outbox WHERE table_name = ?
       ${one ? 'ORDER BY id' : `AND row_uuid IN (${ids.map(() => '?').join(',')})`}`,
      table, ...ids,
    );
    for (const r of rows) {
      out.set(baseKey(table, r.row_uuid), { id: r.id, rowUuid: r.row_uuid, op: r.op, payload: r.payload, fields: parse<FieldTimes>(r.fields) });
    }
  }
  return out;
}

/**
 * A pulled row as this phone should show it: the server's, with this phone's
 * queued edits on top where they are newer. `keep` = the queued columns that
 * still have to go up. Null = leave the local row alone.
 */
export function mergePulled(
  table: SyncTable,
  remote: CloudRow,
  pending: PendingRow,
  base: CloudRow | null,
): { row: CloudRow; keep: FieldTimes } | null {
  const rowAt = isoToMs(remote.updated_at as string) ?? 0;
  const mine = cloudRow(table, pending);
  // Queued by an older version of the app: whole row, newest wins, as it was then.
  if (!mine || !pending.fields) return mine && (isoToMs(mine.updated_at as string) ?? 0) <= rowAt ? { row: remote, keep: {} } : null;

  const times = remote.field_times as Record<string, string> | null | undefined;
  const wins = (column: string): boolean => {
    const at = pending.fields![column];
    // A server without field times: theirs only counts if they really changed it.
    if (times === undefined && base && same(column, remote[column], base[column])) return true;
    return at > (isoToMs(times?.[column] ?? times?.['*']) ?? rowAt);
  };
  const row = { ...remote };
  const keep: FieldTimes = {};
  for (const column of Object.keys(pending.fields)) {
    const group = TOGETHER[table]?.find((g) => g.includes(column)) ?? [column];
    if (!group.filter((c) => c in pending.fields!).every(wins)) continue;
    keep[column] = pending.fields[column];
    if (column in mine) row[column] = mine[column];
  }
  if (pending.op === 'delete' && !SINGLETONS.includes(table) && !('deleted_at' in keep)) return { row: remote, keep: {} };
  return { row, keep };
}

/** Drop what lost from the queue; an edit with nothing left to say goes away. */
export async function settlePending(pending: PendingRow, keep: FieldTimes): Promise<void> {
  const before = Object.keys(pending.fields ?? {}).length;
  const left = Object.keys(keep).length;
  if (left > 0 && left === before) return;
  const db = await openDatabase();
  if (left === 0) await db.runAsync('DELETE FROM sync_outbox WHERE id = ? AND payload IS ?', pending.id, pending.payload);
  else await db.runAsync('UPDATE sync_outbox SET fields = ? WHERE id = ? AND payload IS ?', JSON.stringify(keep), pending.id, pending.payload);
}
