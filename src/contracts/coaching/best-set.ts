/**
 * The "best set" of an exercise in one workout, and the e1RM a set table
 * shows. Shared so the app (summary table, Home feed card), the web workout
 * page and Ask/MCP pick the same set and print the same estimate.
 */
import { e1rm } from './progression';

/** Above this many reps an Epley estimate says little about a max (same cut as MCP's PR_NOTE). */
export const E1RM_MAX_REPS = 12;

export interface BestSetCandidate {
  weightKg: number;
  reps: number;
  completed?: boolean;
  /** null / undefined / 'working' count; warm-up, drop and failure sets don't. */
  setType?: string | null;
}

function isWorking(s: BestSetCandidate): boolean {
  return s.completed !== false && (s.setType == null || s.setType === 'working') && s.reps > 0;
}

/**
 * Best working set: highest estimated 1RM among loaded sets (ties go to the
 * heavier, then the earlier set). Bodyweight-only exercises (no load on any
 * working set) take the set with the most reps. Null when nothing counts.
 */
export function bestSet<T extends BestSetCandidate>(sets: readonly T[]): T | null {
  let best: T | null = null;
  let bestScore = -1;
  const loaded = sets.some((s) => isWorking(s) && s.weightKg > 0);
  for (const s of sets) {
    if (!isWorking(s)) continue;
    if (loaded && !(s.weightKg > 0)) continue;
    const score = loaded ? e1rm(s.weightKg, s.reps) : s.reps;
    if (score > bestScore || (loaded && score === bestScore && best && s.weightKg > best.weightKg)) {
      best = s;
      bestScore = score;
    }
  }
  return best;
}

/** e1RM to print beside a set, in kg; null for bodyweight sets and sets above 12 reps. */
export function displayE1rm(weightKg: number, reps: number): number | null {
  if (!(weightKg > 0) || !(reps >= 1) || reps > E1RM_MAX_REPS) return null;
  return e1rm(weightKg, reps);
}
