/**
 * The cloud side of the sync simulator.
 *
 * `ModelServer` is a stand-in for supabase/sync-schema.sql (`sync_push`, the
 * `stamp_synced_at` trigger and the foreign keys) so the simulator runs without
 * a database. It is a copy, so it can drift: `server-model.test.ts` sends the
 * same requests to it and to the real SQL and compares every answer and row.
 * `PgServer` (pg.ts) is the real thing.
 */
import type { PushOp } from '../../mappers';
import type { PushRowResult } from '../../push';

export type Row = Record<string, unknown>;

export interface PageCursor {
  col: string;
  ts: string;
  /** Null: include rows at exactly `ts`. */
  id: string | null;
}

export interface SimServer {
  reset(): Promise<void>;
  push(table: string, ops: PushOp[]): Promise<PushRowResult[]>;
  page(table: string, idCol: string, orderCol: string, after: PageCursor | null, limit: number): Promise<Row[]>;
  byIds(table: string, idCol: string, ids: string[]): Promise<Row[]>;
}

export const SIM_USER = 'user_sim';

const SINGLETONS = new Set(['profiles', 'user_active_program', 'user_preferences']);

const FOREIGN_KEYS: Record<string, [column: string, parent: string][]> = {
  user_template_exercises: [['template_id', 'user_templates'], ['user_exercise_id', 'user_exercises']],
  user_program_workouts: [['program_id', 'user_programs'], ['user_template_id', 'user_templates']],
  workout_logs: [['template_id', 'user_templates']],
  set_entries: [['workout_log_id', 'workout_logs'], ['user_exercise_id', 'user_exercises']],
  workout_photos: [['workout_log_id', 'workout_logs']],
  user_active_program: [['custom_program_id', 'user_programs']],
};

const ms = (v: unknown) => Date.parse(String(v));

export class ModelServer implements SimServer {
  private tables = new Map<string, Map<string, Row>>();
  private tick = 0;

  /** `fieldMerge` false = the server before `changed` was understood. */
  constructor(readonly fieldMerge = true) {}

  async reset(): Promise<void> {
    this.tables.clear();
    this.tick = 0;
  }

  private table(name: string): Map<string, Row> {
    let t = this.tables.get(name);
    if (!t) this.tables.set(name, (t = new Map()));
    return t;
  }

  /** Strictly increasing, fixed width, so text order is time order. */
  private stamp(): string {
    const n = ++this.tick;
    const sec = Math.floor(n / 1_000_000);
    return `2026-01-01T00:00:${String(sec).padStart(2, '0')}.${String(n % 1_000_000).padStart(6, '0')}+00:00`;
  }

  async push(table: string, ops: PushOp[]): Promise<PushRowResult[]> {
    return ops.map((op, idx) => ({ idx, ...this.one(table, JSON.parse(JSON.stringify(op)) as PushOp) }));
  }

  private one(table: string, op: PushOp): { status: string; message: string | null } {
    const pk = SINGLETONS.has(table) ? 'user_id' : 'id';
    const row: Row = { ...op.row, user_id: SIM_USER };
    delete row.synced_at;
    delete row.field_times;
    const id = String(row[pk]);
    const rows = this.table(table);
    const cur = rows.get(id);
    const done = (status: string) => ({ status, message: null });
    const changed = this.fieldMerge ? (op as { changed?: Record<string, string> }).changed : undefined;

    const missingParent = (r: Row) =>
      (FOREIGN_KEYS[table] ?? []).some(([col, parent]) => r[col] != null && !this.table(parent).has(String(r[col])));
    const write = (next: Row) => {
      if (missingParent(next)) return { status: 'error', message: '23503: foreign key' };
      rows.set(id, { ...next, synced_at: this.stamp() });
      return done('applied');
    };

    if (op.op === 'delete') {
      if (!cur) return done('absent');
      row.deleted_at ??= row.updated_at;
    }
    if (!cur) {
      const older = Object.entries(changed ?? {}).filter(([k, at]) => k in row && ms(at) !== ms(row.updated_at));
      const times = { '*': row.updated_at, ...Object.fromEntries(older) };
      return write({ deleted_at: null, ...row, ...(this.fieldMerge ? { field_times: times } : {}) });
    }
    if (table === 'profiles' && op.op === 'upsert' && !String(row.name ?? '').trim() && !row.onboarding_completed
      && (String(cur.name ?? '').trim() || cur.onboarding_completed)) return done('stale');

    if (!changed) {
      if (ms(row.updated_at) <= ms(cur.updated_at)) return done('stale');
      if (op.op === 'delete') {
        const times = this.fieldMerge ? { field_times: { ...this.times(cur), deleted_at: row.updated_at } } : {};
        return write({ ...cur, deleted_at: row.deleted_at, updated_at: row.updated_at, ...times });
      }
      return write({ ...cur, ...row, ...(this.fieldMerge ? { field_times: { '*': row.updated_at } } : {}) });
    }

    const times = this.times(cur);
    const next: Row = { ...cur };
    let won = false;
    for (const [col, at] of Object.entries(changed)) {
      if (!(col in row) || col === pk) continue;
      if (ms(at) <= ms(times[col] ?? times['*'])) continue;
      next[col] = row[col];
      times[col] = at;
      won = true;
    }
    if (!won) return done('stale');
    if (ms(row.updated_at) > ms(cur.updated_at)) next.updated_at = row.updated_at;
    return write({ ...next, field_times: times });
  }

  private times(cur: Row): Record<string, unknown> {
    return { '*': cur.updated_at, ...((cur.field_times as Row | null) ?? {}) };
  }

  async page(table: string, idCol: string, orderCol: string, after: PageCursor | null, limit: number): Promise<Row[]> {
    const key = (r: Row) => (orderCol === 'updated_at' ? new Date(ms(r.updated_at)).toISOString() : String(r[orderCol]));
    const from = after && orderCol === 'updated_at' ? new Date(ms(after.ts)).toISOString() : after?.ts;
    return [...this.table(table).values()]
      .filter((r) => {
        if (!after || from == null) return true;
        if (after.id == null) return key(r) >= from;
        return key(r) > from || (key(r) === from && String(r[idCol]) > after.id);
      })
      .sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : String(a[idCol]) < String(b[idCol]) ? -1 : 1))
      .slice(0, limit)
      .map((r) => JSON.parse(JSON.stringify(r)) as Row);
  }

  async byIds(table: string, idCol: string, ids: string[]): Promise<Row[]> {
    return (await this.page(table, idCol, 'synced_at', null, Infinity)).filter((r) => ids.includes(String(r[idCol])));
  }
}
