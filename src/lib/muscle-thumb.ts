import { MUSCLE_TO_BODY_REGIONS, type BodyRegion } from '@/contracts/body/body-map';
import type { MuscleGroup } from '@/db/types';

/** The part of the body figure a small square picture shows. */
export interface MuscleThumbView {
  side: 'front' | 'back';
  half: 'upper' | 'lower';
}

const VIEWS: { view: MuscleThumbView; regions: readonly BodyRegion[] }[] = [
  { view: { side: 'front', half: 'upper' }, regions: ['chest', 'deltoids', 'biceps', 'abs', 'obliques', 'forearm'] },
  { view: { side: 'back', half: 'upper' }, regions: ['upper-back', 'lower-back', 'trapezius', 'triceps', 'deltoids'] },
  { view: { side: 'front', half: 'lower' }, regions: ['quadriceps'] },
  { view: { side: 'back', half: 'lower' }, regions: ['hamstring', 'gluteal', 'calves'] },
];

/**
 * Which quarter of the figure says the most about a routine. Every muscle
 * counts once and the first one (the opening lift) a little more, so ties go
 * to what the routine starts with. Null when nothing can be drawn.
 */
export function muscleThumbView(muscles: readonly MuscleGroup[]): MuscleThumbView | null {
  let best: MuscleThumbView | null = null;
  let bestScore = 0;
  for (const { view, regions } of VIEWS) {
    let score = 0;
    muscles.forEach((m, i) => {
      if ((MUSCLE_TO_BODY_REGIONS[m] ?? []).some((r) => regions.includes(r))) score += i === 0 ? 1.5 : 1;
    });
    if (score > bestScore) {
      best = view;
      bestScore = score;
    }
  }
  return best;
}
