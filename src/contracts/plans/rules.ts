/**
 * Programming rules for AI-built plans. Every number here comes from
 * docs/decisions/PROGRAMMING.md, so change both together. The model never
 * decides these: code builds the skeleton from them and re-checks the draft.
 */

export type PlanGoal = 'hypertrophy' | 'strength' | 'general';
export type PlanExperience = 'beginner' | 'intermediate' | 'advanced';
export type SlotRole = 'main' | 'secondary' | 'accessory';

/** What a slot asks for. Patterns are compounds; the rest are isolations for a muscle. */
export type SlotFocus =
  | 'squat'
  | 'hinge'
  | 'horizontal_push'
  | 'horizontal_pull'
  | 'vertical_push'
  | 'vertical_pull'
  | 'single_leg'
  | 'quads'
  | 'hamstrings'
  | 'glutes'
  | 'chest'
  | 'back'
  | 'side_delts'
  | 'rear_delts'
  | 'biceps'
  | 'triceps'
  | 'calves'
  | 'core';

/** How the slot reads in the prompt and the preview. */
export const FOCUS_LABEL: Record<SlotFocus, string> = {
  squat: 'squat (quads)',
  hinge: 'hip hinge (hamstrings, glutes)',
  horizontal_push: 'horizontal press (chest)',
  horizontal_pull: 'row (upper back)',
  vertical_push: 'overhead press (shoulders)',
  vertical_pull: 'vertical pull (lats)',
  single_leg: 'single-leg (quads, glutes)',
  quads: 'quad isolation',
  hamstrings: 'hamstring curl',
  glutes: 'glute isolation',
  chest: 'chest fly or press',
  back: 'lat or upper-back isolation',
  side_delts: 'lateral raise',
  rear_delts: 'rear delt',
  biceps: 'biceps curl',
  triceps: 'triceps extension',
  calves: 'calf raise',
  core: 'core',
};

export interface SplitDay {
  key: string;
  title: string;
  slots: [SlotFocus, SlotRole][];
}

const FULL_A: SplitDay = {
  key: 'A',
  title: 'Full Body A',
  slots: [['squat', 'main'], ['horizontal_push', 'main'], ['horizontal_pull', 'secondary'], ['hinge', 'secondary'], ['side_delts', 'accessory'], ['core', 'accessory']],
};
const FULL_B: SplitDay = {
  key: 'B',
  title: 'Full Body B',
  slots: [['hinge', 'main'], ['vertical_push', 'main'], ['vertical_pull', 'secondary'], ['horizontal_push', 'secondary'], ['single_leg', 'secondary'], ['biceps', 'accessory'], ['triceps', 'accessory']],
};
const FULL_C: SplitDay = {
  key: 'C',
  title: 'Full Body C',
  slots: [['horizontal_pull', 'main'], ['squat', 'secondary'], ['horizontal_push', 'secondary'], ['hamstrings', 'accessory'], ['rear_delts', 'accessory'], ['calves', 'accessory']],
};
const UPPER_A: SplitDay = {
  key: 'U1',
  title: 'Upper A',
  slots: [['horizontal_push', 'main'], ['horizontal_pull', 'main'], ['vertical_push', 'secondary'], ['vertical_pull', 'secondary'], ['side_delts', 'accessory'], ['triceps', 'accessory'], ['biceps', 'accessory']],
};
const UPPER_B: SplitDay = {
  key: 'U2',
  title: 'Upper B',
  slots: [['vertical_pull', 'main'], ['vertical_push', 'main'], ['horizontal_push', 'secondary'], ['horizontal_pull', 'secondary'], ['rear_delts', 'accessory'], ['biceps', 'accessory'], ['triceps', 'accessory']],
};
const LOWER_A: SplitDay = {
  key: 'L1',
  title: 'Lower A',
  slots: [['squat', 'main'], ['hinge', 'secondary'], ['quads', 'accessory'], ['hamstrings', 'accessory'], ['calves', 'accessory'], ['core', 'accessory']],
};
const LOWER_B: SplitDay = {
  key: 'L2',
  title: 'Lower B',
  slots: [['hinge', 'main'], ['single_leg', 'secondary'], ['glutes', 'accessory'], ['hamstrings', 'accessory'], ['calves', 'accessory'], ['core', 'accessory']],
};
const PUSH: SplitDay = {
  key: 'PU',
  title: 'Push',
  slots: [['horizontal_push', 'main'], ['vertical_push', 'secondary'], ['chest', 'accessory'], ['side_delts', 'accessory'], ['triceps', 'accessory']],
};
const PULL: SplitDay = {
  key: 'PL',
  title: 'Pull',
  slots: [['vertical_pull', 'main'], ['horizontal_pull', 'secondary'], ['back', 'accessory'], ['rear_delts', 'accessory'], ['biceps', 'accessory']],
};
const LEGS: SplitDay = {
  key: 'LG',
  title: 'Legs',
  slots: [['squat', 'main'], ['hinge', 'secondary'], ['quads', 'accessory'], ['hamstrings', 'accessory'], ['calves', 'accessory']],
};

/**
 * Split by training days; each hits every major muscle about twice a week
 * (ACSM 2026 floor). The 6-day split repeats push/pull/legs.
 */
export const SPLITS: Record<number, SplitDay[]> = {
  2: [FULL_A, FULL_B],
  3: [FULL_A, FULL_B, FULL_C],
  4: [UPPER_A, LOWER_A, UPPER_B, LOWER_B],
  5: [UPPER_A, LOWER_A, PUSH, PULL, LEGS],
  6: [PUSH, PULL, LEGS, PUSH, PULL, LEGS],
};

/** Program days are weekdays, 1 = Monday (src/db/calc weekdayMon1). Rest days are spread out. */
export const TRAINING_WEEKDAYS: Record<number, number[]> = {
  2: [1, 4],
  3: [1, 3, 5],
  4: [1, 2, 4, 5],
  5: [1, 2, 3, 5, 6],
  6: [1, 2, 3, 4, 5, 6],
};

export const SETS_BY_ROLE: Record<PlanExperience, Record<SlotRole, number>> = {
  beginner: { main: 3, secondary: 3, accessory: 2 },
  intermediate: { main: 3, secondary: 3, accessory: 3 },
  advanced: { main: 4, secondary: 3, accessory: 3 },
};

/** [repsMin, repsMax, restSeconds] per goal and role (PROGRAMMING §2). */
export const REPS_BY_GOAL: Record<PlanGoal, Record<SlotRole, [number, number, number]>> = {
  hypertrophy: { main: [6, 10, 150], secondary: [8, 12, 120], accessory: [10, 15, 90] },
  strength: { main: [3, 6, 180], secondary: [6, 8, 150], accessory: [8, 12, 90] },
  general: { main: [6, 10, 120], secondary: [8, 12, 90], accessory: [10, 15, 60] },
};

/** Muscles the volume check guards. Arms, calves and core ride on the compounds. */
export const MAJOR_MUSCLES = ['chest', 'back', 'shoulders', 'quads', 'hamstrings', 'glutes'] as const;

/** Weekly fractional sets per major muscle: [floor, cap] (PROGRAMMING §2). */
export const WEEKLY_SETS: Record<PlanExperience, [number, number]> = {
  beginner: [4, 14],
  intermediate: [6, 20],
  advanced: [8, 24],
};

/** Weekly fractional sets per major muscle: the target band (PROGRAMMING §2). */
export const TARGET_SETS: Record<PlanExperience, [number, number]> = {
  beginner: [6, 10],
  intermediate: [10, 16],
  advanced: [12, 20],
};

export const MAX_SETS_PER_ROW = 5;
export const MAX_DIRECT_SETS_PER_SESSION = 10;
export const MIN_SLOTS_PER_DAY = 4;

/** About 5 min warm-up + 2.5 min a set, the app's estimate. */
export function setBudget(minutes: number): number {
  return Math.max(8, Math.floor((minutes - 5) / 2.5));
}

export type WeekKind = 'build' | 'deload';
export interface WeekPlan {
  week: number;
  kind: WeekKind;
  /** Target reps in reserve on working sets; the deload is 3+. */
  rir: number;
}

/**
 * Which weeks deload. A reduced week, never full rest: a week off cost
 * strength in Coleman 2024. Beginners skip a short block's deload.
 */
export function deloadWeeks(weeks: number, experience: PlanExperience): number[] {
  if (weeks < 4) return [];
  if (experience === 'beginner') return weeks >= 6 ? [weeks] : [];
  if (weeks < 8) return [weeks];
  const out: number[] = [];
  for (let w = 4; w <= weeks; w += 4) out.push(w);
  if (out[out.length - 1] !== weeks && weeks - out[out.length - 1]! >= 3) out.push(weeks);
  return out;
}

/**
 * Effort ramp inside each block: start about 3 reps short of failure and end
 * about 1 short in the last hard week (PROGRAMMING §3).
 */
export function weekPlan(weeks: number, experience: PlanExperience): WeekPlan[] {
  return weekPlanFor(weeks, deloadWeeks(weeks, experience));
}

/** The same ramp for a plan whose deload weeks are already known (PLANS.md §2a). */
export function weekPlanFor(weeks: number, deloadWeekList: readonly number[]): WeekPlan[] {
  const deloads = new Set(deloadWeekList);
  const out: WeekPlan[] = [];
  let blockStart = 1;
  for (let w = 1; w <= weeks; w++) {
    if (deloads.has(w)) {
      out.push({ week: w, kind: 'deload', rir: 3 });
      blockStart = w + 1;
      continue;
    }
    let blockEnd = w;
    while (blockEnd + 1 <= weeks && !deloads.has(blockEnd + 1)) blockEnd++;
    const len = blockEnd - blockStart + 1;
    const pos = w - blockStart;
    const rir = len <= 1 ? 2 : Math.round(3 - (2 * pos) / (len - 1));
    out.push({ week: w, kind: 'build', rir });
  }
  return out;
}

export interface PlanPreset {
  weeks: number;
  label: string;
}

/** Lengths the builder offers; 4 weeks is the default. */
export const PLAN_PRESETS: PlanPreset[] = [
  { weeks: 1, label: '1 week' },
  { weeks: 4, label: '4 weeks' },
  { weeks: 6, label: '6 weeks' },
  { weeks: 8, label: '8 weeks' },
  { weeks: 12, label: '12 weeks' },
];
