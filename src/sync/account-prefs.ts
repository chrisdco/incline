/** Cross-device account preferences. Unit lives on profile; AI opt-in stays per-device. */
import { DEFAULT_PROGRESSION_AUTONOMY, isProgressionAutonomy, type ProgressionAutonomy } from '@/contracts/coaching/progression';
import {
  DUMBBELL_LOAD_DEFAULT,
  isDumbbellLoad,
  sanitizeDumbbellLoads,
  type DumbbellLoad,
} from '@/contracts/coaching/dumbbell-load';
import { sanitizeWeightSteps } from '@/contracts/coaching/load-step';
import { sanitizeSectionLayouts, type SectionLayout } from '@/contracts/layout/sections';
import { DEFAULT_MASCOT, isMascotPref, type MascotPref } from '@/contracts/visual/mascot';
import { DEFAULT_ACCENT_THEME } from '@/lib/accent-themes';

export const ACCOUNT_PREF_KEYS = [
  'themeMode',
  'accentTheme',
  'calendarHeatMetric',
  'weekStartsOn',
  'weeklyWorkoutGoal',
  'enabledBodyMetrics',
  'showWarmUpSets',
  'showRpe',
  'autoStartRest',
  'defaultRestSeconds',
  'showSessionGhost',
  'showStreaks',
  'exerciseWeightUnits',
  'progressionAutonomy',
  'dumbbellLoadDefault',
  'exerciseDumbbellLoads',
  'exerciseWeightSteps',
  'mascot',
  'hiddenSeedTemplates',
  'sectionLayouts',
] as const;

export const ACCOUNT_PREFS_ROW = 'prefs';
export const ACCOUNT_PREFS_UPDATED_AT_KEY = 'account_prefs_updated_at';

export type AccountPrefKey = (typeof ACCOUNT_PREF_KEYS)[number];

export type AccountPrefsPayload = {
  themeMode: string;
  accentTheme: string;
  calendarHeatMetric: string;
  weekStartsOn: string;
  weeklyWorkoutGoal: number;
  enabledBodyMetrics: string[];
  showWarmUpSets: boolean;
  showRpe: boolean;
  autoStartRest: boolean;
  defaultRestSeconds: number;
  showSessionGhost: boolean;
  /** Weeks and sessions in a row, on every screen. */
  showStreaks: boolean;
  /** exerciseRefKey → 'metric' | 'imperial' (display only). */
  exerciseWeightUnits: Record<string, 'metric' | 'imperial'>;
  /** Plateau fixes: ask first, auto-apply low-risk coach fixes, or off (PROGRESSION.md §6). */
  progressionAutonomy: ProgressionAutonomy;
  /** What a dumbbell weight means by default (contracts/coaching/dumbbell-load). */
  dumbbellLoadDefault: DumbbellLoad;
  /** exerciseRefKey → 'each' | 'total'; overrides the default per exercise. */
  exerciseDumbbellLoads: Record<string, DumbbellLoad>;
  /** exerciseRefKey → the step its weight goes up by, in its display unit. */
  exerciseWeightSteps: Record<string, number>;
  /** The little character's look, or 'off' (contracts/visual/mascot). */
  mascot: MascotPref;
  /**
   * Built-in routine ids the user deleted (#195). Built-ins have no cloud row,
   * so this list is their tombstone; devices merge it as a union.
   */
  hiddenSeedTemplates: number[];
  /** screenKey → the person's section order and visibility (contracts/layout/sections). */
  sectionLayouts: Record<string, SectionLayout>;
};

export const ACCOUNT_PREF_DEFAULTS: AccountPrefsPayload = {
  themeMode: 'system',
  accentTheme: DEFAULT_ACCENT_THEME,
  calendarHeatMetric: 'volume',
  weekStartsOn: 'monday',
  weeklyWorkoutGoal: 4,
  enabledBodyMetrics: ['bodyweight', 'waist', 'arms', 'chest'],
  showWarmUpSets: true,
  showRpe: true,
  autoStartRest: true,
  defaultRestSeconds: 90,
  showSessionGhost: true,
  showStreaks: true,
  exerciseWeightUnits: {},
  progressionAutonomy: DEFAULT_PROGRESSION_AUTONOMY,
  dumbbellLoadDefault: DUMBBELL_LOAD_DEFAULT,
  exerciseDumbbellLoads: {},
  exerciseWeightSteps: {},
  mascot: DEFAULT_MASCOT,
  hiddenSeedTemplates: [],
  sectionLayouts: {},
};

export function pickAccountPrefs(state: Record<string, unknown>): AccountPrefsPayload {
  return {
    themeMode: typeof state.themeMode === 'string' ? state.themeMode : ACCOUNT_PREF_DEFAULTS.themeMode,
    accentTheme:
      typeof state.accentTheme === 'string' ? state.accentTheme : ACCOUNT_PREF_DEFAULTS.accentTheme,
    calendarHeatMetric:
      typeof state.calendarHeatMetric === 'string'
        ? state.calendarHeatMetric
        : ACCOUNT_PREF_DEFAULTS.calendarHeatMetric,
    weekStartsOn:
      typeof state.weekStartsOn === 'string' ? state.weekStartsOn : ACCOUNT_PREF_DEFAULTS.weekStartsOn,
    weeklyWorkoutGoal:
      typeof state.weeklyWorkoutGoal === 'number'
        ? state.weeklyWorkoutGoal
        : ACCOUNT_PREF_DEFAULTS.weeklyWorkoutGoal,
    enabledBodyMetrics: Array.isArray(state.enabledBodyMetrics)
      ? state.enabledBodyMetrics.filter((m): m is string => typeof m === 'string')
      : ACCOUNT_PREF_DEFAULTS.enabledBodyMetrics,
    showWarmUpSets:
      typeof state.showWarmUpSets === 'boolean'
        ? state.showWarmUpSets
        : ACCOUNT_PREF_DEFAULTS.showWarmUpSets,
    showRpe: typeof state.showRpe === 'boolean' ? state.showRpe : ACCOUNT_PREF_DEFAULTS.showRpe,
    autoStartRest:
      typeof state.autoStartRest === 'boolean'
        ? state.autoStartRest
        : ACCOUNT_PREF_DEFAULTS.autoStartRest,
    defaultRestSeconds:
      typeof state.defaultRestSeconds === 'number'
        ? state.defaultRestSeconds
        : ACCOUNT_PREF_DEFAULTS.defaultRestSeconds,
    showSessionGhost:
      typeof state.showSessionGhost === 'boolean'
        ? state.showSessionGhost
        : ACCOUNT_PREF_DEFAULTS.showSessionGhost,
    showStreaks: typeof state.showStreaks === 'boolean' ? state.showStreaks : ACCOUNT_PREF_DEFAULTS.showStreaks,
    exerciseWeightUnits: sanitizeExerciseWeightUnits(state.exerciseWeightUnits),
    progressionAutonomy: isProgressionAutonomy(state.progressionAutonomy)
      ? state.progressionAutonomy
      : DEFAULT_PROGRESSION_AUTONOMY,
    dumbbellLoadDefault: isDumbbellLoad(state.dumbbellLoadDefault)
      ? state.dumbbellLoadDefault
      : DUMBBELL_LOAD_DEFAULT,
    exerciseDumbbellLoads: sanitizeDumbbellLoads(state.exerciseDumbbellLoads),
    exerciseWeightSteps: sanitizeWeightSteps(state.exerciseWeightSteps),
    mascot: isMascotPref(state.mascot) ? state.mascot : DEFAULT_MASCOT,
    hiddenSeedTemplates: sanitizeSeedIds(state.hiddenSeedTemplates),
    sectionLayouts: sanitizeSectionLayouts(state.sectionLayouts),
  };
}

/** Positive integer ids, unique and sorted (so equal lists compare equal). */
export function sanitizeSeedIds(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  const ids = value.filter((v): v is number => Number.isInteger(v) && v > 0);
  return [...new Set(ids)].sort((a, b) => a - b);
}

/** Keep only `refKey → 'metric' | 'imperial'` entries; anything else is dropped. */
export function sanitizeExerciseWeightUnits(value: unknown): Record<string, 'metric' | 'imperial'> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: Record<string, 'metric' | 'imperial'> = {};
  for (const [key, unit] of Object.entries(value as Record<string, unknown>)) {
    if (typeof key === 'string' && key.length > 0 && (unit === 'metric' || unit === 'imperial')) {
      out[key] = unit;
    }
  }
  return out;
}

export function accountPrefsChanged(
  a: Record<string, unknown>,
  b: Record<string, unknown>,
): boolean {
  return JSON.stringify(pickAccountPrefs(a)) !== JSON.stringify(pickAccountPrefs(b));
}
