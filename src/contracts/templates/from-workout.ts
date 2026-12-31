/** Turning finished sets into a routine: my own workout or a friend's, the same way. Weights never come along. */
import { usualRepRange } from '../coaching/set-targets';
import { countsAsRoutineSet } from './session-changes';

export const DEFAULT_REST_SECONDS = 90;

/** Drops don't count, and one odd set doesn't move the rep range (TRAINING-RULES.md "Your usual reps"). */
export function plannedSets(sets: readonly { type: string | null | undefined; reps: number }[]) {
  const reps = sets.filter((s) => countsAsRoutineSet(s.type)).map((s) => s.reps);
  const range = usualRepRange(reps) ?? usualRepRange([8])!;
  return { targetSets: Math.max(1, reps.length), targetRepsMin: range.min, targetRepsMax: range.max };
}

/** A superset needs two: one exercise left on its own is just an exercise. */
export function pairedOnly<T extends { supersetGroup: number | null }>(rows: readonly T[]): T[] {
  const n = new Map<number, number>();
  for (const { supersetGroup: g } of rows) if (g != null) n.set(g, (n.get(g) ?? 0) + 1);
  return rows.map((r) => (r.supersetGroup != null && n.get(r.supersetGroup)! < 2 ? { ...r, supersetGroup: null } : r));
}

/** My "Push day" stays; the one I save from Maya becomes "Push day (Maya)", then "Push day (Maya 2)". */
export function freeRoutineName(name: string, person: string, taken: readonly string[]): string {
  const used = new Set(taken.map((t) => t.trim().toLowerCase()));
  const first = person.trim().split(/\s+/)[0] || 'copy';
  for (let i = 0; ; i++) {
    const tail = i === 0 ? '' : ` (${first}${i > 1 ? ` ${i}` : ''})`;
    const next = `${name.trim().slice(0, 80 - tail.length).trim()}${tail}`;
    if (!used.has(next.toLowerCase())) return next;
  }
}
