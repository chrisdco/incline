/**
 * Saving someone's workout as a routine of mine (docs/decisions/NEXT-FEATURES.md, part 3).
 * Exercises, order, supersets, sets, reps and rest come along; weights, notes and effort never do.
 */
import { DEFAULT_REST_SECONDS, pairedOnly, plannedSets } from '../templates/from-workout';
import { clampWarmups } from '../templates/warmups';
import type { SharedWorkout } from './people';

/** One exercise of the workout as the server describes it, enough to find it here or add it. */
export interface ExercisePlan {
  /** Its catalogue id; null: they made it themselves. */
  ref: string | null;
  warmups: number;
  restSeconds: number | null;
  superset: number | null;
  muscle: string | null;
  equipment: string | null;
  pattern: string | null;
  category: string | null;
  compound: boolean;
}

export interface RoutineRow {
  name: string;
  plan: ExercisePlan;
  targetSets: number;
  targetRepsMin: number;
  targetRepsMax: number;
  restSeconds: number;
  warmupSets: number;
  supersetGroup: number | null;
}

/** Whose workout a saved routine came from. */
export interface Credit {
  handle: string;
  name: string;
}

const text = (v: unknown) => (typeof v === 'string' && v ? v : null);
const whole = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null);

export function parseExercisePlan(value: unknown): ExercisePlan | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  return {
    ref: text(v.ref),
    warmups: whole(v.warmups) ?? 0,
    restSeconds: whole(v.rest),
    superset: whole(v.superset),
    muscle: text(v.muscle),
    equipment: text(v.equipment),
    pattern: text(v.pattern),
    category: text(v.category),
    compound: v.compound === true,
  };
}

export function parseCredits(value: unknown): Record<string, Credit> {
  const out: Record<string, Credit> = {};
  for (const raw of Array.isArray(value) ? value : []) {
    const id = text(raw?.id);
    const handle = text(raw?.handle);
    if (id && handle) out[id] = { handle, name: text(raw.name)?.trim() || `@${handle}` };
  }
  return out;
}

/** The routine this workout becomes. Empty until every set is loaded. */
export function routineFromShared(workout: Pick<SharedWorkout, 'exercises'>): RoutineRow[] {
  return pairedOnly(
    workout.exercises.flatMap((e) =>
      e.plan
        ? [{
            name: e.name.trim().slice(0, 100) || 'Exercise',
            plan: e.plan,
            ...plannedSets((e.list ?? []).map((s) => ({ type: s.kind, reps: s.reps }))),
            restSeconds: Math.min(e.plan.restSeconds ?? DEFAULT_REST_SECONDS, 3600),
            warmupSets: clampWarmups(e.plan.warmups),
            supersetGroup: e.plan.superset,
          }]
        : [],
    ),
  );
}
