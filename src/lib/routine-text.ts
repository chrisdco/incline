import { formatRest } from '@/lib/format-rest';

/** "2 warm-up + 3 × 6–10 · 2:00 rest · superset": one exercise of a routine, in one line. */
export function routineLine(r: {
  warmupSets: number;
  targetSets: number;
  targetRepsMin: number;
  targetRepsMax: number;
  restSeconds: number;
  supersetGroup: number | null;
}, ...more: (string | null | undefined)[]): string {
  const reps = r.targetRepsMax !== r.targetRepsMin ? `${r.targetRepsMin}–${r.targetRepsMax}` : `${r.targetRepsMin}`;
  return [
    `${r.warmupSets > 0 ? `${r.warmupSets} warm-up + ` : ''}${r.targetSets} × ${reps}`,
    r.restSeconds > 0 ? `${formatRest(r.restSeconds)} rest` : null,
    r.supersetGroup != null ? 'superset' : null,
    ...more,
  ].filter(Boolean).join(' · ');
}
