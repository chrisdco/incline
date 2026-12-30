/**
 * What to aim for next time, set by set (TRAINING-RULES.md "Next time"). Pure
 * and shared; weights are canonical kg. Each weight used last time progresses
 * on its own, so a heavy set plus a lighter back-off stays that way.
 */
import type { Unit } from '../mcp/tools';
import { comebackLoad } from '../plans/crowds';
import type { StepRule } from './load-step';
import { e1rm, stepLoadKg } from './progression';
import { TRAINING } from './training-rules';

export interface DoneSet {
  weightKg: number;
  reps: number;
  /** Null = not rated (ignored). */
  rpe?: number | null;
  dirty?: boolean;
}

export interface RepRange {
  min: number;
  max: number;
}

export type TargetChange = 'add-reps' | 'add-load' | 'below-range' | 'clean-up' | 'hard-hold' | 'hold' | 'comeback' | 'tired' | 'cut-short' | 'typo';

export interface SetTarget {
  weightKg: number;
  reps: number;
  change: TargetChange;
}

export interface TargetInput {
  /** Last session's working sets, in order. */
  last: readonly DoneSet[];
  range: RepRange;
  /** Heaviest set of each session before the last one, newest first; omitted = unknown. */
  before?: readonly DoneSet[];
  /** Working sets planned. */
  sets: number;
  unit: Unit;
  /** Load step in the display unit (gym plates); omitted = standard. */
  increment?: StepRule;
  tired?: boolean;
  lastAt?: number | null;
  now?: number;
}

const same = (a: number, b: number) => Math.abs(a - b) < 0.01;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** Reps to expect at a new weight, from a set just done (Epley, rounded down). */
export function expectedReps(set: { weightKg: number; reps: number }, atKg: number): number {
  if (!(atKg > 0)) return set.reps;
  return Math.max(1, Math.floor((e1rm(set.weightKg, set.reps) / atKg - 1) * 30 + 1e-6));
}

/** The heaviest weight that is far beyond every recent session (800 for 80); null = none. */
export function typoWeightKg(last: readonly DoneSet[], before: readonly DoneSet[] = []): number | null {
  if (before.length < TRAINING.typoMinSessions) return null;
  const limit = Math.max(...before.map((s) => s.weightKg)) * TRAINING.typoFactor;
  const top = Math.max(0, ...last.map((s) => s.weightKg));
  return limit > 0 && top > limit ? top : null;
}

/** Targets for every planned set; empty when nothing was lifted last time. */
export function nextSetTargets(input: TargetInput): SetTarget[] {
  const done = input.last.filter((s) => s.weightKg > 0 && s.reps > 0);
  if (done.length === 0) return [];
  // Never build on a typo: use the other sets, or the session before.
  const typo = typoWeightKg(done, input.before) !== null;
  const limit = typo ? Math.max(...input.before!.map((s) => s.weightKg)) * TRAINING.typoFactor : Infinity;
  const real = done.filter((s) => s.weightKg <= limit);
  const last = real.length > 0 ? real : [input.before![0]!];
  const cutShort = done.length < input.sets * TRAINING.cutShortShare;
  const { range, unit, increment } = input;
  const lower = (kg: number) => {
    const w = stepLoadKg(kg, unit, -1, increment);
    return w > 0 ? w : kg;
  };

  const target = (s: DoneSet): SetTarget => {
    if (input.lastAt != null && input.now != null) {
      const back = comebackLoad(s.weightKg, input.lastAt, input.now, unit, increment);
      if (back.lighter) return { weightKg: back.weightKg, reps: s.reps, change: 'comeback' };
    }
    if (input.tired) return { weightKg: lower(s.weightKg), reps: s.reps, change: 'tired' };

    if (typo) return { weightKg: s.weightKg, reps: s.reps, change: 'typo' };

    const group = last.filter((x) => same(x.weightKg, s.weightKg));
    if (group.some((x) => x.dirty)) return { weightKg: s.weightKg, reps: s.reps, change: 'clean-up' };

    const fewest = Math.min(...group.map((x) => x.reps));
    if (fewest < range.max) {
      return {
        weightKg: s.weightKg,
        reps: Math.max(s.reps, fewest + 1),
        change: fewest < range.min ? 'below-range' : 'add-reps',
      };
    }
    if ((group.at(-1)!.rpe ?? 0) >= TRAINING.hardSetRpe) return { weightKg: s.weightKg, reps: s.reps, change: 'hard-hold' };
    if (cutShort) return { weightKg: s.weightKg, reps: s.reps, change: 'cut-short' };
    const up = stepLoadKg(s.weightKg, unit, 1, increment);
    const heavier = last.filter((x) => x.weightKg > s.weightKg + 0.01).map((x) => x.weightKg);
    if (heavier.length > 0 && up >= Math.min(...heavier) - 0.01) return { weightKg: s.weightKg, reps: s.reps, change: 'hold' };
    return { weightKg: up, reps: clamp(expectedReps({ weightKg: s.weightKg, reps: fewest }, up), range.min, range.max), change: 'add-load' };
  };

  const out = last.map(target);
  const n = Math.max(1, input.sets);
  while (out.length < n) out.push({ ...lightest(out) });
  return out.slice(0, n);
}

function lightest(targets: readonly SetTarget[]): SetTarget {
  return targets.reduce((a, b) => (b.weightKg < a.weightKg ? b : a), targets[0]!);
}

/** The heaviest target: what a one-line summary leads with. */
export function headlineTarget(targets: readonly SetTarget[]): SetTarget | null {
  if (targets.length === 0) return null;
  return targets.reduce((a, b) => (b.weightKg > a.weightKg + 0.01 ? b : a), targets[0]!);
}

/** Target for the nth working set (0-based); sets past the plan repeat the lightest. */
export function targetAt<T extends { weight: number }>(targets: readonly T[], index: number): T | null {
  if (targets.length === 0) return null;
  return targets[index] ?? targets.reduce((a, b) => (b.weight < a.weight ? b : a), targets[0]!);
}

/** Middle rep count (the higher of the two for an even count); 0 when empty. */
export function middleReps(reps: readonly number[]): number {
  const xs = reps.filter((r) => r > 0).sort((a, b) => a - b);
  return xs.length ? xs[Math.floor(xs.length / 2)]! : 0;
}

/** Range around the reps someone usually does; null with nothing to go on. */
export function usualRepRange(reps: readonly number[]): RepRange | null {
  const mid = Math.round(middleReps(reps));
  if (!(mid > 0)) return null;
  return { min: Math.max(1, mid - TRAINING.usualRangeSpread), max: mid + TRAINING.usualRangeSpread };
}
