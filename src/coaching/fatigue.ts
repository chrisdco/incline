import { expectedReps, type RepRange } from '@/contracts/coaching/set-targets';
import { TRAINING } from '@/contracts/coaching/training-rules';
import type { StepRule } from '@/contracts/coaching/load-step';
import type { Unit } from '@/db/types';
import { formatWeight } from '@/db/calc';
import { COACHING_RULE_VERSION, type CoachingInsight } from './types';
import { decreaseLoad } from './plates';

export type FatigueKind = 'reps_drop';

export interface FatigueSet {
  weight: number;
  reps: number;
  completed: boolean;
  setType?: string | null;
  repQuality?: string | null;
}

export interface FatigueCue {
  kind: FatigueKind;
  title: string;
  body: string;
  suggestedWeight: number;
  suggestedReps: number;
}

/**
 * Reps falling off during a workout (TRAINING-RULES.md "During a workout").
 * Lowering the weight is never a problem by itself; only reps that collapse
 * against an earlier set at the same or a heavier weight are. A set still in
 * the rep range is fine too. Suggestions only, never blocks logging.
 */
export function detectSetFatigue(sets: readonly FatigueSet[], unit: Unit, range?: RepRange | null, steps?: StepRule): FatigueCue | null {
  const working = sets.filter((s) => s.completed && (s.setType ?? 'working') === 'working' && s.weight > 0 && s.reps > 0);
  const last = working.at(-1);
  if (!last || working.length < 2) return null;
  if (range && last.reps >= range.min) return null;
  const before = working.slice(0, -1).find((s) => s.weight >= last.weight - 0.01);
  if (!before) return null;
  const lost = before.reps - last.reps;
  if (lost < TRAINING.repsLost || lost < before.reps * TRAINING.repsLostShare) return null;

  const lighter = decreaseLoad(last.weight, unit, steps);
  const weight = lighter > 0 ? lighter : last.weight;
  return {
    kind: 'reps_drop',
    title: 'Reps falling off',
    body: `${before.reps} reps became ${last.reps}. Go down to ${formatWeight(weight, unit)}, rest longer, or stop here.`,
    suggestedWeight: weight,
    suggestedReps: Math.max(last.reps, expectedReps({ weightKg: last.weight, reps: last.reps }, weight)),
  };
}

export function fatigueInsight(cue: FatigueCue, exerciseName: string): CoachingInsight {
  return {
    id: `fatigue-${cue.kind}`,
    kind: 'fatigue',
    severity: 'warning',
    title: cue.title,
    body: `${exerciseName}: ${cue.body}`,
    ruleVersion: COACHING_RULE_VERSION,
  };
}
