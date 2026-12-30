import { stepAt, stepShown, type StepRule } from '@/contracts/coaching/load-step';
import type { Gym, Unit } from '@/db/types';
import { displayToKg, kgToDisplay } from '@/lib/units';

/**
 * Plate math. Weights in and out are canonical **kg**; the increment and the
 * rounding happen in the display unit, so an imperial lifter gets 5 lb jumps
 * that land on real plates (135 → 140 lb), not 2.5 kg jumps shown as 5.5 lb.
 *
 * Every helper takes an optional step rule (contracts/coaching/load-step):
 * a gym's plates (#243), light dumbbells, or the person's own step.
 */

/** Smallest standard load increment, in the display unit. */
export function smallestIncrement(unit: Unit): number {
  return unit === 'metric' ? 2.5 : 5;
}

/**
 * The jump a gym's plates allow, in `displayUnit`: one pair of its smallest
 * plate, never finer than the standard step (a full standard set behaves
 * exactly as no gym). `undefined` (use the standard step) when there is no
 * gym, the gym is in the other unit, or it lists no plates.
 */
export function gymIncrement(
  gym: Pick<Gym, 'unit' | 'plates'> | null | undefined,
  displayUnit: Unit,
): number | undefined {
  if (!gym || gym.unit !== displayUnit) return undefined;
  const sizes = gym.plates.filter((p) => p > 0);
  if (sizes.length === 0) return undefined;
  return Math.max(smallestIncrement(displayUnit), Math.min(...sizes) * 2);
}

function roundDisplay(value: number, inc: number, direction: 'up' | 'nearest' | 'down'): number {
  const steps = value / inc;
  if (direction === 'up') return Math.ceil(steps - 1e-9) * inc;
  if (direction === 'nearest') return Math.round(steps) * inc;
  return Math.floor(steps + 1e-9) * inc;
}

/** Snap a kg weight to the nearest valid plate increment of `unit`. */
export function roundToIncrement(
  weightKg: number,
  unit: Unit,
  direction: 'up' | 'nearest' | 'down' = 'nearest',
  rule?: StepRule,
): number {
  if (weightKg <= 0) return weightKg;
  const inc = stepAt(kgToDisplay(weightKg, unit), unit, rule);
  return displayToKg(roundDisplay(kgToDisplay(weightKg, unit), inc, direction), unit);
}

export function increaseLoad(weightKg: number, unit: Unit, rule?: StepRule): number {
  return displayToKg(stepShown(kgToDisplay(weightKg, unit), unit, 1, rule), unit);
}

export function decreaseLoad(weightKg: number, unit: Unit, rule?: StepRule): number {
  return displayToKg(stepShown(kgToDisplay(weightKg, unit), unit, -1, rule), unit);
}

/** Share of the load a drop keeps: ~20% lighter (WORKOUT-SETS.md "Drop sets"). */
export const DROP_SET_FRACTION = 0.8;

/**
 * Next drop's load: ~20% off, rounded to the unit's plates, always at least
 * one step lighter, never below zero. Bodyweight (0) stays 0.
 */
export function dropSetLoad(weightKg: number, unit: Unit, rule?: StepRule): number {
  if (!(weightKg > 0)) return 0;
  const shown = kgToDisplay(weightKg, unit);
  const inc = stepAt(shown * DROP_SET_FRACTION, unit, rule);
  const target = Math.min(roundDisplay(shown * DROP_SET_FRACTION, inc, 'nearest'), shown - inc);
  return Math.max(0, displayToKg(target, unit));
}
