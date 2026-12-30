import { headlineTarget, nextSetTargets, type TargetChange } from '@/contracts/coaching/set-targets';
import { formatWeight } from '@/db/calc';
import { COACHING_RULE_VERSION, type OverloadInput, type ReasonCode, type TargetSet, type TrainingSuggestion } from './types';
import { stepShown } from '@/contracts/coaching/load-step';
import { kgToDisplay } from '@/lib/units';
import { describeTargets } from './targets-text';

const CODE_BY_CHANGE: Record<TargetChange, ReasonCode> = {
  'add-load': 'hit_rep_range_increase_load',
  'add-reps': 'hold_weight_add_reps',
  'below-range': 'partial_miss_hold',
  'clean-up': 'clean_up',
  'hard-hold': 'high_rpe_hold',
  hold: 'partial_miss_hold',
  comeback: 'comeback',
  tired: 'readiness_hold',
  'cut-short': 'cut_short',
  typo: 'typo_hold',
};

function reasonText(code: ReasonCode, input: OverloadInput, targets: readonly TargetSet[]): string {
  const aim = describeTargets(targets, input.unit);
  const top = Math.max(0, ...input.lastWorkingSets.map((s) => s.weight));
  // What really goes on: from 4 kg to 5 is 1, not a whole step.
  const shown = kgToDisplay(top, input.unit);
  const step = `${Math.round((stepShown(shown, input.unit, 1, input.increment) - shown) * 100) / 100} ${input.unit === 'imperial' ? 'lb' : 'kg'}`;
  switch (code) {
    case 'hit_rep_range_increase_load':
      return `Every set reached ${input.targetRepsMax} reps, so add ${step}: ${aim}.`;
    case 'hold_weight_add_reps':
      return `Same weight, one more rep: ${aim}.`;
    case 'partial_miss_hold':
      return `Same weight, build the reps up to ${input.targetRepsMin}: ${aim}.`;
    case 'clean_up':
      return `Some reps were dirty. Same again, but clean: ${aim}.`;
    case 'cut_short': {
      const done = input.lastWorkingSets.filter((s) => s.weight > 0 && s.reps > 0).length;
      const ticked = input.lastTicked ?? done;
      if (ticked > done) return `You did ${ticked} of ${input.targetSets} sets last time, but only ${done} ${done === 1 ? 'has' : 'have'} a weight, so keep the weight: ${aim}.`;
      return `You did ${done} of ${input.targetSets} sets last time, so keep the weight and do them all: ${aim}.`;
    }
    case 'typo_hold': {
      return `${formatWeight(top, input.unit)} last time looks like a typo, so it is left out: ${aim}.`;
    }
    case 'high_rpe_hold':
      return `The last set was very hard. Same again before adding weight: ${aim}.`;
    case 'comeback':
      return `You had a break from this lift, so start a little lighter: ${aim}.`;
    case 'readiness_hold':
      return `You checked in tired, so go a little lighter: ${aim}.`;
    default:
      return 'No sets logged yet. Start with a weight you can control.';
  }
}

/**
 * Next time's targets, set by set (docs/decisions/TRAINING-RULES.md). The rules
 * live in the shared contract; this turns them into the app's suggestion.
 * `weight` / `reps` are the heaviest set's; `sets` has every set.
 */
export function suggestNextLoad(input: OverloadInput): TrainingSuggestion {
  const targets = nextSetTargets({
    last: input.lastWorkingSets.map((s) => ({ weightKg: s.weight, reps: s.reps, rpe: s.rpe, dirty: s.dirty })),
    before: input.before?.map((s) => ({ weightKg: s.weight, reps: s.reps })),
    range: { min: input.targetRepsMin, max: input.targetRepsMax },
    sets: input.targetSets,
    unit: input.unit,
    increment: input.increment,
    tired: input.readiness === 'tired',
    lastAt: input.lastAt,
    now: input.now,
  });
  const top = headlineTarget(targets);
  const code: ReasonCode = top ? CODE_BY_CHANGE[top.change] : 'no_history';
  const sets = targets.map((t) => ({ weight: t.weightKg, reps: t.reps }));
  return {
    exerciseId: input.exerciseId,
    exerciseName: input.exerciseName,
    weight: top?.weightKg ?? 0,
    reps: top?.reps ?? input.targetRepsMin,
    sets,
    targetSets: input.targetSets,
    reasonCode: code,
    reasonText: reasonText(code, input, sets),
    ruleVersion: COACHING_RULE_VERSION,
  };
}
