import { addDays } from '@/contracts/plans/plan-progress';
import { startOfWeek } from '@/db/calc';

export type CelebrationKind = 'meaningful' | 'normal';

/** Contextual one-liner for the finish celebration (no springy checkmark hero). */
export function finishCelebrationMessage(input: {
  prCount: number;
  weekSessions: number;
  /** Cut short: the summary says so itself, so no praise and no confetti. */
  short?: boolean;
}): string | null {
  // The record card says it better than a sentence would.
  if (input.prCount > 0 || input.short) return null;
  if (input.weekSessions >= 3) {
    return `${input.weekSessions} workouts this week.`;
  }
  return 'Workout saved.';
}

/** Full confetti/Lottie for PRs or solid weekly consistency; message-only otherwise. */
export function celebrationKind(input: {
  prCount: number;
  weekSessions: number;
  short?: boolean;
}): CelebrationKind {
  if (input.prCount > 0) return 'meaningful';
  if (input.weekSessions >= 3 && !input.short) return 'meaningful';
  return 'normal';
}

export function currentWeekBounds(now = Date.now()): { startMs: number; endMs: number } {
  const startMs = startOfWeek(now);
  return { startMs, endMs: addDays(startMs, 7) };
}
