type Unit = 'metric' | 'imperial';

/**
 * How far one step up or down in weight goes (TRAINING-RULES.md "The step"):
 * 2.5 kg or 5 lb, unless the gym's plates or the person say otherwise. Smaller
 * steps for light dumbbells were tried and taken out (owner, 2026-12-30): they
 * are a choice, not a guess. Display units.
 */
export interface LoadSteps {
  /** Omitted = 2.5 kg / 5 lb. */
  increment?: number;
  /** Where it came from, for "Why this weight?". */
  source?: StepSource;
}

export type StepSource = 'standard' | 'gym' | 'own';
/** What functions take: a plain step, the full rule, or nothing for the standard. */
export type StepRule = number | LoadSteps | undefined;

/** Steps a person can pick for one exercise. */
export const STEP_CHOICES: Record<Unit, readonly number[]> = {
  metric: [0.5, 1, 2, 2.5, 5],
  imperial: [1, 2.5, 5, 10],
};

/** Equipment whose weight is a number on it, so it has steps. */
export const LOADED_EQUIPMENT: ReadonlySet<string> = new Set(['barbell', 'dumbbell', 'machine', 'cable', 'kettlebell']);

const EPS = 1e-6;

/**
 * Loads (or estimated maxes) closer than this are the same: 140 lb typed is
 * 63.50293 kg, 140 lb suggested is 63.503.
 */
export const SAME_LOAD_KG = 0.01;

/** Whether `kg` is really more than `best`: a tie is never a record. */
export function beatsKg(kg: number, best: number): boolean {
  return kg - best > SAME_LOAD_KG + EPS;
}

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

export function loadSteps(input: {
  /** The person's own step for this exercise. */
  own?: number | null;
  /** The step this gym's plates allow. */
  gym?: number;
}): LoadSteps {
  if (input.own != null && input.own > 0) return { increment: input.own, source: 'own' };
  return input.gym != null ? { increment: input.gym, source: 'gym' } : { source: 'standard' };
}

/** The step itself, in the display unit. */
export function stepAt(unit: Unit, rule: StepRule): number {
  const step = typeof rule === 'number' ? rule : rule?.increment;
  return step != null && step > 0 ? step : standardStep(unit);
}

/**
 * One step from `shown`, landing on the step's own marks. From between two
 * marks it takes the nearer one if that is a real change (4 kg goes to 5, not
 * 7.5; 77 goes to 80). Never below zero.
 */
export function stepShown(shown: number, unit: Unit, dir: 1 | -1, rule: StepRule): number {
  const step = stepAt(unit, rule);
  const marks = (shown + dir * step) / step;
  const next = dir === 1 ? Math.floor(marks + 0.4 - EPS) : Math.ceil(marks - 0.4 + EPS);
  return Math.max(0, next * step);
}

/** The settings that decide a lift's steps, straight from the settings store. */
export interface StepPrefs {
  exerciseWeightSteps?: Readonly<Record<string, number>>;
}

export function stepPrefs(s: StepPrefs): StepPrefs {
  return { exerciseWeightSteps: s.exerciseWeightSteps };
}
