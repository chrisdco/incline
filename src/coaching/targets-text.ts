import { formatWeight } from '@/db/calc';
import type { Unit } from '@/db/types';
import type { TargetSet } from './types';

/** "82.5 kg × 6" when every set is the same, else each set: "75 kg × 7, 70 kg × 8". */
export function describeTargets(sets: readonly TargetSet[], unit: Unit): string {
  const one = (s: TargetSet) => `${formatWeight(s.weight, unit)} × ${s.reps}`;
  const all = sets.map(one);
  return new Set(all).size === 1 ? all[0]! : all.join(', ');
}
