import type { SetPatch } from '@/db/queries';

/**
 * Reps typed in a finished workout. A set added there starts unticked, and an
 * unticked set counts nowhere, so typing its reps ticks it. Not when the
 * number stayed the same (the cursor only passed through), and not when the
 * person took the tick off.
 */
export function repsEdit(
  set: { reps: number; completed: boolean },
  reps: number,
  untickedByHand: boolean,
): SetPatch {
  const typed = reps > 0 && reps !== set.reps;
  return typed && !set.completed && !untickedByHand ? { reps, completed: true } : { reps };
}

/** The same for a weight typed on a set whose reps were already filled in. */
export function weightEdit(
  set: { weight: number; reps: number; completed: boolean },
  weight: number,
  untickedByHand: boolean,
): SetPatch {
  const typed = weight !== set.weight && set.reps > 0;
  return typed && !set.completed && !untickedByHand ? { weight, completed: true } : { weight };
}
