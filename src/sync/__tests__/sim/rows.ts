/** The same picture of the data from a phone and from the server, so they can be compared. */
import type { TestDbHandle } from '@/db/__tests__/sqlite-adapter';
import type { Row, SimServer } from './server';

export interface Item {
  table: string;
  id: string;
  parent: string | null;
  deleted: boolean;
  /** What a person can change, by the name they would use for it. */
  fields: Record<string, string>;
}
export type Picture = Map<string, Item>;

const time = (v: unknown) => (v == null ? 'none' : String(typeof v === 'number' ? v : Date.parse(String(v))));
const json = (v: unknown) => JSON.stringify(typeof v === 'string' ? JSON.parse(v) : v);
const exercise = (r: Row) => String(r.user_exercise_id ?? r.catalog_external_id);

/** Fields that only make sense together are one field here (and in src/sync/merge.ts). */
const FIELDS: Record<string, { parent?: string; fields: (r: Row) => Record<string, unknown> }> = {
  user_exercises: { fields: (r) => ({ name: r.name, muscle: r.primary_muscle, tips: r.tips }) },
  user_templates: { fields: (r) => ({ name: r.name, description: r.description, minutes: r.estimated_minutes }) },
  user_template_exercises: {
    parent: 'template_id',
    fields: (r) => ({ exercise: exercise(r), order: r.sort_order, sets: r.target_sets, reps: `${r.target_reps_min}-${r.target_reps_max}`, rest: r.rest_seconds, notes: r.notes }),
  },
  gyms: { fields: (r) => ({ name: r.name, equipment: `${r.unit} ${r.bar_weight} ${json(r.plates)}` }) },
  workout_logs: {
    fields: (r) => ({
      name: r.name, notes: r.notes, routine: r.template_id, gym: r.gym_uuid, volume: r.total_volume,
      times: `${time(r.started_at)} ${time(r.ended_at)} ${r.duration_seconds}`,
    }),
  },
  set_entries: {
    parent: 'workout_log_id',
    fields: (r) => ({ exercise: exercise(r), order: r.set_index, weight: r.weight, reps: r.reps, done: !!r.completed, type: r.set_type, rpe: r.rpe }),
  },
  bodyweight_entries: { fields: (r) => ({ weight: `${r.weight} ${r.unit}`, at: time(r.recorded_at) }) },
  coach_memory: { fields: (r) => ({ fact: `${r.text} (${r.status})` }) },
  user_programs: { fields: (r) => ({ name: r.name, description: r.description, weeks: r.weeks }) },
  user_program_workouts: {
    parent: 'program_id',
    fields: (r) => ({ routine: r.user_template_id, day: `${r.week}/${r.day}` }),
  },
  // Which plan is running: one per person, "none" when it is off or its plan is gone.
  user_active_program: { fields: (r) => ({ plan: r.plan }) },
  profiles: { fields: (r) => ({ name: r.name, goal: r.goal, bio: r.bio }) },
};

/** Worked out by the app, not typed by anyone: must match everywhere, but nobody can "lose" it. */
export const DERIVED = new Set(['workout_logs.volume', 'set_entries.order', 'user_template_exercises.order']);

const LOCAL_SQL: Record<string, string> = {
  user_exercises: 'SELECT *, uuid AS id FROM exercises WHERE is_custom = 1',
  user_templates: 'SELECT *, uuid AS id FROM workout_templates WHERE is_custom = 1',
  user_template_exercises: `SELECT c.*, c.uuid AS id, p.uuid AS template_id, e.external_id AS catalog_external_id,
      CASE WHEN e.is_custom = 1 THEN e.uuid END AS user_exercise_id
    FROM template_exercises c JOIN workout_templates p ON p.id = c.template_id JOIN exercises e ON e.id = c.exercise_id WHERE p.is_custom = 1`,
  gyms: 'SELECT *, uuid AS id FROM gyms',
  workout_logs: 'SELECT w.*, w.uuid AS id, t.uuid AS template_id FROM workout_logs w LEFT JOIN workout_templates t ON t.id = w.template_id',
  set_entries: `SELECT c.*, c.uuid AS id, p.uuid AS workout_log_id, e.external_id AS catalog_external_id,
      CASE WHEN e.is_custom = 1 THEN e.uuid END AS user_exercise_id
    FROM set_entries c JOIN workout_logs p ON p.id = c.workout_log_id JOIN exercises e ON e.id = c.exercise_id`,
  bodyweight_entries: 'SELECT *, uuid AS id FROM bodyweight_entries',
  coach_memory: 'SELECT *, uuid AS id FROM coach_memory',
  user_programs: 'SELECT *, uuid AS id FROM programs WHERE is_custom = 1',
  user_program_workouts: `SELECT c.*, c.uuid AS id, p.uuid AS program_id, t.uuid AS user_template_id
    FROM program_workouts c JOIN programs p ON p.id = c.program_id JOIN workout_templates t ON t.id = c.template_id WHERE p.is_custom = 1`,
  user_active_program: `SELECT 'me' AS id, COALESCE((SELECT p.uuid || ' from ' || json_extract(kv.value, '$.startedAt')
      FROM kv JOIN programs p ON p.id = json_extract(kv.value, '$.programId') AND p.deleted_at IS NULL
      WHERE kv.key = 'active_program'), 'none') AS plan`,
  profiles: "SELECT *, 'me' AS id FROM user_profile",
};

const PARENT_TABLE: Record<string, string> = { set_entries: 'workout_logs', user_template_exercises: 'user_templates', user_program_workouts: 'user_programs' };

const ONE_PER_PERSON = new Set(['profiles', 'user_active_program']);

function picture(rows: [table: string, rows: Row[]][]): Picture {
  const out: Picture = new Map();
  for (const [table, list] of rows) {
    const spec = FIELDS[table];
    for (const r of list) {
      const id = ONE_PER_PERSON.has(table) ? 'me' : String(r.id);
      const fields = Object.fromEntries(Object.entries(spec.fields(r)).map(([k, v]) => [k, String(v ?? '')]));
      const parent = spec.parent ? String(r[spec.parent]) : null;
      out.set(`${table}/${id}`, { table, id, parent, deleted: r.deleted_at != null, fields });
    }
  }
  return out;
}

export async function phonePicture(db: TestDbHandle): Promise<Picture> {
  const rows: [string, Row[]][] = [];
  for (const [table, sql] of Object.entries(LOCAL_SQL)) rows.push([table, await db.getAllAsync<Row>(sql)]);
  return picture(rows);
}

export async function serverPicture(server: SimServer): Promise<Picture> {
  const rows: [string, Row[]][] = [];
  for (const table of Object.keys(FIELDS)) {
    rows.push([table, await server.page(table, ONE_PER_PERSON.has(table) ? 'user_id' : 'id', 'synced_at', null, Infinity)]);
  }
  const list = (table: string) => rows.find(([t]) => t === table)![1];
  const active = list('user_active_program')[0];
  const running = active && !active.deleted_at
    && list('user_programs').some((p) => p.id === active.custom_program_id && !p.deleted_at);
  const plan = running ? `${String(active.custom_program_id)} from ${time(active.started_at)}` : 'none';
  rows.find(([t]) => t === 'user_active_program')![1] = [{ plan }];
  return picture(rows);
}

/** What a person sees: not deleted, and not inside something deleted. */
export function visible(p: Picture): Picture {
  return new Map([...p].filter(([, item]) => {
    if (item.deleted) return false;
    const parentTable = PARENT_TABLE[item.table];
    if (!parentTable) return true;
    const parent = p.get(`${parentTable}/${item.parent}`);
    return !!parent && !parent.deleted;
  }));
}
