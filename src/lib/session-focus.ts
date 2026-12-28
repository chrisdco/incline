import type { SetEntry } from '@/db/types';

/** Where an exercise sits in the scroll content, from its layout. */
export interface BlockSpan {
  y: number;
  height: number;
}

/** Exercise header height: once this much is scrolled away, its name is gone. */
const HEADER = 44;
/** Below this much left on screen, the next exercise's own header takes over. */
const TAIL = 96;

/**
 * The exercise whose sets are under the top edge while its own header is
 * scrolled off, or null when a header is in view and says it already.
 */
export function stickyExerciseAt(
  scrollY: number,
  order: readonly number[],
  spans: ReadonlyMap<number, BlockSpan>,
): number | null {
  for (const id of order) {
    const span = spans.get(id);
    if (!span) continue;
    if (scrollY > span.y + HEADER && scrollY < span.y + span.height - TAIL) return id;
  }
  return null;
}

/** Exercises with every set done, except the one being worked on: these fold. */
export function finishedExercises(sets: readonly SetEntry[], activeExerciseId: number | null): number[] {
  const open = new Set<number>();
  const seen = new Set<number>();
  for (const s of sets) {
    seen.add(s.exerciseId);
    if (!s.completed) open.add(s.exerciseId);
  }
  return [...seen].filter((id) => !open.has(id) && id !== activeExerciseId);
}
