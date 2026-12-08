/**
 * Plans an edit to an existing routine from a whole new exercise list (MCP
 * `edit_routine`): match each new row to a stored row of the same exercise so
 * it keeps its id (the phone updates rather than re-creates it), keep superset
 * groups the caller can't see, and describe the change in plain lines so the
 * user can say yes before anything is written. The write itself is
 * diffRoutineRows (routine-form.ts), the same path as the web editor.
 */
import type { RoutineExerciseRef, RoutineFormRow, StoredRoutineRow } from './routine-form';

export interface NamedStoredRow extends StoredRoutineRow {
  name: string;
}

export interface RoutineEditRow {
  ref: RoutineExerciseRef;
  name: string;
  sets: number;
  repsMin: number;
  repsMax: number;
  restSeconds: number;
  /** Undefined keeps the stored value (0 for a new row). */
  warmupSets?: number;
  /** Undefined keeps the stored note ('' for a new row). */
  notes?: string;
}

const refKeyOf = (ref: RoutineExerciseRef) => (ref.refType === 'catalog' ? `catalog:${ref.externalId}` : `custom:${ref.userExerciseId}`);
const storedKey = (r: StoredRoutineRow) => (r.ref_type === 'catalog' ? `catalog:${r.catalog_external_id}` : `custom:${r.user_exercise_id}`);
const reps = (min: number, max: number) => (min === max ? `${min}` : `${min}–${max}`);
const prescription = (sets: number, min: number, max: number) => `${sets}×${reps(min, max)}`;

export function planRoutineEdit(
  stored: readonly NamedStoredRow[],
  next: readonly RoutineEditRow[],
): { rows: RoutineFormRow[]; changes: string[] } {
  const ordered = [...stored].sort((a, b) => a.sort_order - b.sort_order);
  const pool = new Map<string, NamedStoredRow[]>();
  for (const r of ordered) pool.set(storedKey(r), [...(pool.get(storedKey(r)) ?? []), r]);

  const changes: string[] = [];
  const matched: (NamedStoredRow | undefined)[] = [];
  const rows: RoutineFormRow[] = next.map((n) => {
    const prior = pool.get(refKeyOf(n.ref))?.shift();
    matched.push(prior);
    const row: RoutineFormRow = {
      id: prior?.id ?? null,
      ref: n.ref,
      sets: n.sets,
      repsMin: n.repsMin,
      repsMax: n.repsMax,
      restSeconds: n.restSeconds,
      warmupSets: n.warmupSets ?? prior?.warmup_sets ?? 0,
      notes: n.notes ?? prior?.notes ?? '',
      supersetGroup: prior?.superset_group ?? null,
    };
    if (!prior) {
      changes.push(`Add ${n.name}: ${prescription(n.sets, n.repsMin, n.repsMax)}, rest ${n.restSeconds}s`);
      return row;
    }
    const parts: string[] = [];
    const before = prescription(prior.target_sets, prior.target_reps_min, prior.target_reps_max);
    const after = prescription(row.sets, row.repsMin, row.repsMax);
    if (before !== after) parts.push(`${before} → ${after}`);
    if (prior.rest_seconds !== row.restSeconds) parts.push(`rest ${prior.rest_seconds}s → ${row.restSeconds}s`);
    if ((prior.warmup_sets ?? 0) !== row.warmupSets) parts.push(`warm-ups ${prior.warmup_sets ?? 0} → ${row.warmupSets}`);
    if ((prior.notes ?? '') !== row.notes) parts.push(row.notes ? `note "${row.notes}"` : 'note removed');
    if (parts.length) changes.push(`${prior.name}: ${parts.join(', ')}`);
    return row;
  });

  for (const left of pool.values()) for (const r of left) changes.push(`Remove ${r.name}`);

  // Order: the kept rows in their new order vs their old order.
  const keptBefore = ordered.filter((r) => matched.includes(r)).map((r) => r.id);
  const keptAfter = matched.filter((r): r is NamedStoredRow => !!r).map((r) => r.id);
  if (keptBefore.join() !== keptAfter.join()) changes.push('Reorder exercises');
  return { rows, changes };
}
