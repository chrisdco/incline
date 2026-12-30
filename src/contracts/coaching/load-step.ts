import type { DumbbellLoad } from './dumbbell-load';

type Unit = 'metric' | 'imperial';

/**
 * How far one step up or down in weight goes (TRAINING-RULES.md "The step").
 * 2.5 kg is a small step on a squat and half as much again on a 5 kg lateral
 * raise, so light dumbbells go by the smaller steps racks have there.
 * The person's own choice for an exercise beats every rule. Display units.
 */
export interface LoadSteps {
  /** The step for normal weights; omitted = 2.5 kg / 5 lb. */
  increment?: number;
  /** Up to and including `upTo`, weights go by `step`. */
  light?: { step: number; upTo: number };
  /** Where it came from, for "Why this weight?". */
  source?: StepSource;
}

export type StepSource = 'standard' | 'gym' | 'light' | 'own';
/** What functions take: a plain step, the full rule, or nothing for the standard. */
export type StepRule = number | LoadSteps | undefined;

/** One dumbbell. Racks commonly go 1–10 kg by 1, then by 2 or 2.5. */
const LIGHT_DUMBBELL: Record<Unit, { step: number; upTo: number }> = {
  metric: { step: 1, upTo: 10 },
  imperial: { step: 2.5, upTo: 20 },
};

/** Steps a person can pick for one exercise. */
export const STEP_CHOICES: Record<Unit, readonly number[]> = {
  metric: [0.5, 1, 2, 2.5, 5],
  imperial: [1, 2.5, 5, 10],
};

/** Equipment whose weight is a number on it, so it has steps. */
export const LOADED_EQUIPMENT: ReadonlySet<string> = new Set(['barbell', 'dumbbell', 'machine', 'cable', 'kettlebell']);

const EPS = 1e-6;
const on = (v: number, grid: number) => Math.abs(v / grid - Math.round(v / grid)) < 1e-3;

export function standardStep(unit: Unit): number {
  return unit === 'imperial' ? 5 : 2.5;
}

/** A synced map of exercise ref key → step; anything odd is dropped. */
export function sanitizeWeightSteps(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const [k, step] of Object.entries(v as Record<string, unknown>)) {
    if (k.length > 0 && k.length <= 200 && typeof step === 'number' && step >= 0.25 && step <= 50) out[k] = step;
  }
  return out;
}

/**
 * This rack goes by 2.5 kg all the way down: 2.5 or 7.5 was lifted, and
 * nothing light that such a rack doesn't have.
 */
function coarseRack(seen: readonly number[], coarse: number, light: { step: number; upTo: number }): boolean {
  const small = seen.filter((w) => w > 0 && w <= light.upTo + EPS);
  return small.some((w) => !on(w, light.step)) && small.every((w) => on(w, coarse));
}

export function loadSteps(input: {
  unit: Unit;
  /** What the weight means for a dumbbell lift; null = not a dumbbell lift. */
  dumbbell: DumbbellLoad | null;
  /** The person's own step for this exercise. */
  own?: number | null;
  /** The step this gym's plates allow. */
  gym?: number;
  /** Weights lifted lately, in the display unit. */
  seen?: readonly number[];
}): LoadSteps {
  if (input.own != null && input.own > 0) return { increment: input.own, source: 'own' };
  const base: LoadSteps = input.gym != null ? { increment: input.gym, source: 'gym' } : { source: 'standard' };
  if (!input.dumbbell) return base;
  const hands = input.dumbbell === 'total' ? 2 : 1;
  const one = LIGHT_DUMBBELL[input.unit];
  const light = { step: one.step * hands, upTo: one.upTo * hands };
  if (coarseRack(input.seen ?? [], standardStep(input.unit) * hands, light)) return base;
  return { ...base, light };
}

/** The step from this weight, going up (1), down (-1) or just rounding (0). */
export function stepAt(shown: number, unit: Unit, rule: StepRule, dir: 1 | -1 | 0 = 0): number {
  const r = typeof rule === 'number' ? { increment: rule } : rule ?? {};
  if (r.light && (dir === 1 ? shown < r.light.upTo - EPS : shown <= r.light.upTo + EPS)) return r.light.step;
  return r.increment != null && r.increment > 0 ? r.increment : standardStep(unit);
}

/** Where the step from this weight came from. */
export function stepSource(shown: number, rule: LoadSteps): StepSource {
  if (rule.light && shown < rule.light.upTo - EPS) return 'light';
  return rule.source ?? 'standard';
}

/** One step from `shown`, on the grid, never jumping over where the small steps end. Never below zero. */
export function stepShown(shown: number, unit: Unit, dir: 1 | -1, rule: StepRule): number {
  const step = stepAt(shown, unit, rule, dir);
  const next = Math.round((shown + dir * step) / step + EPS) * step;
  const edge = typeof rule === 'object' ? rule.light?.upTo : undefined;
  if (edge != null && (shown - edge) * (next - edge) < 0) return edge;
  return Math.max(0, next);
}

/** The settings that decide a lift's steps, straight from the settings store. */
export interface StepPrefs {
  exerciseWeightSteps?: Readonly<Record<string, number>>;
  exerciseDumbbellLoads?: Readonly<Record<string, DumbbellLoad>>;
  dumbbellLoadDefault?: DumbbellLoad;
}

export function stepPrefs(s: StepPrefs): StepPrefs {
  return {
    exerciseWeightSteps: s.exerciseWeightSteps,
    exerciseDumbbellLoads: s.exerciseDumbbellLoads,
    dumbbellLoadDefault: s.dumbbellLoadDefault,
  };
}
