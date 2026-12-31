/** A friend's workout as a routine of mine (src/contracts/social/save.ts). */
import type { RoutineRow } from '@/contracts/social/save';
import { freeRoutineName, pairedOnly } from '@/contracts/templates/from-workout';
import { CATEGORY_LABELS, EQUIPMENT_LABELS, MUSCLE_LABELS } from '@/lib/labels';

import { openDatabase } from '../client';
import type { Category, Equipment, MovementPattern, MuscleGroup } from '../types';
import { mutate, type Tx } from '../write';
import { insertCustomExercise } from './exercises';
import { insertTemplateWithExercises, type NewTemplateExercise } from './templates';

type Reader = Pick<Tx, 'getAllAsync'>;

const PATTERNS: readonly MovementPattern[] = ['horizontal_push', 'vertical_push', 'horizontal_pull', 'vertical_pull', 'squat_hinge', 'isolation', 'carry', 'core'];

/** Same name whatever the capitals, spaces or dashes, in any alphabet. */
const nameKey = (name: string) => name.normalize('NFKC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)?.join(' ') ?? name;

type ExerciseToFind = Pick<RoutineRow, 'name' | 'plan'>;

/** The same exercise here, by catalogue id, else by name with mine first. null: it would be added. */
export async function findExercises(db: Reader, rows: readonly ExerciseToFind[]): Promise<(number | null)[]> {
  const refs = [...new Set(rows.flatMap((r) => r.plan.ref ?? []))];
  const found = refs.length
    ? await db.getAllAsync<{ id: number; external_id: string }>(
        `SELECT id, external_id FROM exercises WHERE is_custom = 0 AND deleted_at IS NULL AND external_id IN (${refs.map(() => '?').join(',')})`,
        ...refs,
      )
    : [];
  const byRef = new Map(found.map((e) => [e.external_id, e.id]));
  const byName = new Map<string, number>();
  if (rows.some((r) => !r.plan.ref || !byRef.has(r.plan.ref))) {
    const all = await db.getAllAsync<{ id: number; name: string }>('SELECT id, name FROM exercises WHERE deleted_at IS NULL ORDER BY is_custom DESC, id');
    for (const e of all) {
      const key = nameKey(e.name);
      if (!byName.has(key)) byName.set(key, e.id);
    }
  }
  return rows.map((r) => (r.plan.ref ? byRef.get(r.plan.ref) : undefined) ?? byName.get(nameKey(r.name)) ?? null);
}

export type FoundRow = RoutineRow & {
  /** The exercise here, or null when saving adds it to mine. */
  exerciseId: number | null;
};

/** Exactly what gets saved. Two of theirs can be one of mine: one row, all its sets. */
async function resolve(db: Reader, rows: readonly RoutineRow[]): Promise<FoundRow[]> {
  const ids = await findExercises(db, rows);
  const out = new Map<string, FoundRow>();
  for (const [i, row] of rows.entries()) {
    const exerciseId = ids[i]!;
    const key = exerciseId == null ? nameKey(row.name) : `#${exerciseId}`;
    const same = out.get(key);
    out.set(key, same
      ? {
          ...same,
          targetSets: same.targetSets + row.targetSets,
          targetRepsMin: Math.min(same.targetRepsMin, row.targetRepsMin),
          targetRepsMax: Math.max(same.targetRepsMax, row.targetRepsMax),
          restSeconds: Math.max(same.restSeconds, row.restSeconds),
          warmupSets: Math.max(same.warmupSets, row.warmupSets),
        }
      : { ...row, exerciseId });
  }
  return pairedOnly([...out.values()]);
}

export interface SharedRoutineLook {
  /** Free among my routines. */
  name: string;
  rows: FoundRow[];
  /** My first routine from the same workout: not an easier copy I made of it later. */
  have: { id: number; name: string } | null;
}

/** What saving would do, before it does it. */
export async function lookAtSharedRoutine(rows: readonly RoutineRow[], from: { name: string; person: string; source: string }): Promise<SharedRoutineLook> {
  const db = await openDatabase();
  const [found, mine] = await Promise.all([
    resolve(db, rows),
    db.getAllAsync<{ id: number; name: string; source_workout: string | null }>(
      'SELECT id, name, source_workout FROM workout_templates WHERE deleted_at IS NULL ORDER BY created_at, id',
    ),
  ]);
  const have = mine.find((t) => t.source_workout === from.source);
  return {
    name: freeRoutineName(from.name, from.person, mine.map((t) => t.name)),
    rows: found,
    have: have ? { id: have.id, name: have.name } : null,
  };
}

/** Exercises I don't have, the routine and its rows in one write. */
export async function saveSharedRoutine(rows: readonly RoutineRow[], routine: { name: string; minutes: number; source: string }): Promise<number> {
  if (rows.length === 0) throw new Error('No exercises to save');
  const tables = ['workout_templates', 'template_exercises', 'exercises', 'exercise_aliases', 'exercise_secondary_muscles', 'exercise_instructions'] as const;
  return mutate(tables, async (tx) => {
    const exercises: NewTemplateExercise[] = [];
    for (const row of await resolve(tx, rows)) {
      exercises.push({ ...row, exerciseId: row.exerciseId ?? (await insertCustomExercise(tx, describe(row))), notes: '' });
    }
    return insertTemplateWithExercises(tx, routine.name, '', null, routine.minutes > 0 ? routine.minutes : 45, exercises, routine.source);
  });
}

/** Anything this app doesn't know falls back to what an import uses. */
export function describe({ name, plan }: ExerciseToFind) {
  const known = <T extends string>(v: string | null, labels: Record<T, string>, other: T): T => (v != null && Object.hasOwn(labels, v) ? (v as T) : other);
  return {
    name,
    primaryMuscle: known<MuscleGroup>(plan.muscle, MUSCLE_LABELS, 'full_body'),
    equipment: known<Equipment>(plan.equipment, EQUIPMENT_LABELS, 'other'),
    category: known<Category>(plan.category, CATEGORY_LABELS, 'strength'),
    movementPattern: PATTERNS.find((p) => p === plan.pattern) ?? null,
    isCompound: plan.compound,
  };
}
