/**
 * A whole routine as an editor submits it (web today; an MCP `edit_routine`
 * later): parse and clamp the input, then diff it against the synced rows so
 * only what changed is written. Rows keep their ids, so the phone updates the
 * same template_exercises rows (last write wins per row, by updated_at) and
 * removed rows become soft deletes it can pull.
 */
import { MAX_TEMPLATE_NAME, MAX_TEMPLATE_ROWS, REPS_RANGE, SETS_RANGE } from './template-edit';

export const MAX_ROUTINE_DESCRIPTION = 280;
export const MAX_ROW_NOTES = 200;
export const REST_RANGE = [0, 600] as const;
export const WARMUP_RANGE = [0, 5] as const;

export type RoutineExerciseRef =
  | { refType: 'catalog'; externalId: string }
  | { refType: 'custom'; userExerciseId: string };

export interface RoutineFormRow {
  /** Existing synced row id; null for a row added in this edit. */
  id: string | null;
  ref: RoutineExerciseRef;
  sets: number;
  repsMin: number;
  repsMax: number;
  restSeconds: number;
  warmupSets: number;
  notes: string;
  /** Kept as-is; the web editor doesn't build supersets yet. */
  supersetGroup: number | null;
}

export interface RoutineForm {
  name: string;
  description: string;
  rows: RoutineFormRow[];
}

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function text(v: unknown, max: number): string {
  if (typeof v !== 'string') return '';
  return v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function int(v: unknown, [lo, hi]: readonly [number, number], dflt: number): number {
  const n = typeof v === 'string' && v.trim() ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isFinite(n)) return dflt;
  return Math.min(hi, Math.max(lo, Math.round(n)));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseRef(v: unknown): RoutineExerciseRef | null {
  if (!isRecord(v)) return null;
  if (v.refType === 'catalog' && typeof v.externalId === 'string' && v.externalId.trim() && v.externalId.length <= 80) {
    return { refType: 'catalog', externalId: v.externalId.trim() };
  }
  if (v.refType === 'custom' && typeof v.userExerciseId === 'string' && UUID.test(v.userExerciseId)) {
    return { refType: 'custom', userExerciseId: v.userExerciseId };
  }
  return null;
}

export function parseRoutineForm(raw: unknown): Parsed<RoutineForm> {
  if (!isRecord(raw)) return { ok: false, error: 'Nothing to save.' };
  const name = text(raw.name, MAX_TEMPLATE_NAME);
  if (!name) return { ok: false, error: 'Give the routine a name.' };
  if (!Array.isArray(raw.rows)) return { ok: false, error: 'Nothing to save.' };
  if (raw.rows.length > MAX_TEMPLATE_ROWS) return { ok: false, error: `A routine holds up to ${MAX_TEMPLATE_ROWS} exercises.` };
  const rows: RoutineFormRow[] = [];
  const seen = new Set<string>();
  for (const item of raw.rows) {
    if (!isRecord(item)) return { ok: false, error: 'One exercise row is malformed.' };
    const ref = parseRef(item.ref);
    if (!ref) return { ok: false, error: 'One exercise is missing; remove it and add it again.' };
    const id = typeof item.id === 'string' && UUID.test(item.id) && !seen.has(item.id) ? item.id : null;
    if (id) seen.add(id);
    let repsMin = int(item.repsMin, REPS_RANGE, 8);
    let repsMax = int(item.repsMax, REPS_RANGE, repsMin);
    if (repsMin > repsMax) [repsMin, repsMax] = [repsMax, repsMin];
    rows.push({
      id,
      ref,
      sets: int(item.sets, SETS_RANGE, 3),
      repsMin,
      repsMax,
      restSeconds: int(item.restSeconds, REST_RANGE, 90),
      warmupSets: int(item.warmupSets, WARMUP_RANGE, 0),
      notes: text(item.notes, MAX_ROW_NOTES),
      supersetGroup: typeof item.supersetGroup === 'number' && Number.isInteger(item.supersetGroup) ? item.supersetGroup : null,
    });
  }
  return { ok: true, value: { name, description: text(raw.description, MAX_ROUTINE_DESCRIPTION), rows } };
}

/** A synced row as stored (user_template_exercises), the fields the editor owns. */
export interface StoredRoutineRow {
  id: string;
  ref_type: 'catalog' | 'custom';
  catalog_external_id: string | null;
  user_exercise_id: string | null;
  sort_order: number;
  target_sets: number;
  target_reps_min: number;
  target_reps_max: number;
  rest_seconds: number;
  warmup_sets?: number | null;
  notes: string | null;
  superset_group: number | null;
}

export type RoutineRowWrite = Omit<StoredRoutineRow, 'warmup_sets' | 'notes'> & { warmup_sets: number; notes: string };

/**
 * What to write: rows whose content or position changed (or are new, with
 * `isNew`), and ids that left the routine. Unchanged rows aren't touched, so
 * an untouched row edited on the phone meanwhile keeps the phone's version.
 */
export function diffRoutineRows(
  stored: readonly StoredRoutineRow[],
  next: readonly RoutineFormRow[],
  newId: () => string,
): { upserts: (RoutineRowWrite & { isNew: boolean })[]; removedIds: string[] } {
  const byId = new Map(stored.map((r) => [r.id, r]));
  const kept = new Set<string>();
  const upserts: (RoutineRowWrite & { isNew: boolean })[] = [];
  next.forEach((row, i) => {
    const prior = row.id ? byId.get(row.id) : undefined;
    const write: RoutineRowWrite = {
      id: prior ? prior.id : newId(),
      ref_type: row.ref.refType,
      catalog_external_id: row.ref.refType === 'catalog' ? row.ref.externalId : null,
      user_exercise_id: row.ref.refType === 'custom' ? row.ref.userExerciseId : null,
      sort_order: i,
      target_sets: row.sets,
      target_reps_min: row.repsMin,
      target_reps_max: row.repsMax,
      rest_seconds: row.restSeconds,
      warmup_sets: row.warmupSets,
      notes: row.notes,
      superset_group: row.supersetGroup,
    };
    if (prior) {
      kept.add(prior.id);
      const same =
        prior.ref_type === write.ref_type &&
        (prior.catalog_external_id ?? null) === write.catalog_external_id &&
        (prior.user_exercise_id ?? null) === write.user_exercise_id &&
        prior.sort_order === write.sort_order &&
        prior.target_sets === write.target_sets &&
        prior.target_reps_min === write.target_reps_min &&
        prior.target_reps_max === write.target_reps_max &&
        prior.rest_seconds === write.rest_seconds &&
        (prior.warmup_sets ?? 0) === write.warmup_sets &&
        (prior.notes ?? '') === write.notes &&
        (prior.superset_group ?? null) === write.superset_group;
      if (!same) upserts.push({ ...write, isNew: false });
    } else {
      upserts.push({ ...write, isNew: true });
    }
  });
  const removedIds = stored.filter((r) => !kept.has(r.id)).map((r) => r.id);
  return { upserts, removedIds };
}
