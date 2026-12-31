import type { SoFar, SoFarPeriod } from '@/contracts/progress/so-far';
import type { BodyGoal, KeyLift, PlanGoal } from '@/contracts/plans/plan-goal';
import type { AccountVisibility, Audience, VisibilityMap } from '@/contracts/social/visibility';
import type { SectionLayout } from '@/contracts/layout/sections';
import type { MascotPref } from '@/contracts/visual/mascot';
import type { DumbbellLoad } from '@/contracts/coaching/dumbbell-load';
import type { RepQuality } from '@/contracts/coaching/rep-quality';
import type { ProgressionAutonomy } from '@/contracts/coaching/progression';

export type MuscleGroup =
  | 'chest'
  | 'back'
  | 'shoulders'
  | 'biceps'
  | 'triceps'
  | 'quads'
  | 'hamstrings'
  | 'glutes'
  | 'calves'
  | 'core'
  | 'forearms'
  | 'traps'
  | 'full_body';

export type MovementPattern =
  | 'horizontal_push'
  | 'vertical_push'
  | 'horizontal_pull'
  | 'vertical_pull'
  | 'squat_hinge'
  | 'isolation'
  | 'carry'
  | 'core';

export type Equipment =
  | 'barbell'
  | 'dumbbell'
  | 'machine'
  | 'cable'
  | 'kettlebell'
  | 'bodyweight'
  | 'band'
  | 'other';

export type Category = 'strength' | 'cardio' | 'mobility' | 'accessory';
export type Goal = 'build_muscle' | 'gain_strength' | 'lose_fat' | 'improve_endurance';
export type Unit = 'metric' | 'imperial';
export type ThemeMode = 'system' | 'light' | 'dark';
export type AccentTheme = 'indigo' | 'teal' | 'copper' | 'coral' | 'emerald' | 'mint' | 'rose' | 'electron';
export type Difficulty = 'beginner' | 'intermediate' | 'advanced';
export type ExperienceLevel = 'beginner' | 'intermediate' | 'advanced';

/** Which artwork to render for exercise demonstrations. */
export type ExerciseMediaStyle = 'auto' | 'gif' | 'illustration';
/** Whether multi-frame illustrations cycle or hold a static pose. */
export type ExerciseMediaAnimation = 'cycle' | 'static';
/** __DEV__-only override for testing media strategies. */
export type DevExerciseMediaOverride = 'off' | 'auto' | 'gif' | 'illustration';

export interface Exercise {
  id: number;
  name: string;
  aliases: string[];
  primaryMuscle: MuscleGroup;
  secondaryMuscles: MuscleGroup[];
  movementPattern: MovementPattern | null;
  equipment: Equipment;
  category: Category;
  isCompound: boolean;
  isCustom: boolean;
  source: 'seed' | 'exercisedb' | 'custom';
  externalId: string | null;
  difficulty: string | null;
  defaultRestSeconds: number;
  instructions: string[];
  tips: string | null;
  imageUrl: string | null;
  /** Cross-device key ('custom:<uuid>' | 'catalog:<ext>'); keys per-exercise prefs. */
  refKey: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface TemplateExercise {
  id: number;
  templateId: number;
  exerciseId: number;
  sortOrder: number;
  targetSets: number;
  targetRepsMin: number;
  targetRepsMax: number;
  restSeconds: number;
  notes: string;
  /** Shared non-null id links adjacent exercises into a superset/circuit. */
  supersetGroup: number | null;
  /** Warm-up sets created ahead of the working sets when the routine starts. */
  warmupSets: number;
  /** Joined exercise (populated by queries). */
  exercise?: Exercise;
}

export interface WorkoutTemplate {
  id: number;
  name: string;
  description: string;
  category: string;
  difficulty: Difficulty;
  estimatedMinutes: number;
  isCustom: boolean;
  /** The friend's workout it was saved from. */
  sourceWorkout?: string | null;
  createdAt: number;
  updatedAt: number;
  /** Joined exercises ordered by sort_order (populated by queries). */
  exercises?: TemplateExercise[];
}

export interface ProgramWorkout {
  id: number;
  programId: number;
  templateId: number;
  week: number;
  day: number;
  sortOrder: number;
  templateName?: string;
  estimatedMinutes?: number;
  template?: WorkoutTemplate;
}

export interface Program {
  id: number;
  name: string;
  description: string;
  weeks: number;
  isCustom: boolean;
  /** What the plan is for (PLANS.md §12); null when not set. */
  goal: PlanGoal | null;
  bodyGoal: BodyGoal | null;
  /** Up to three lifts the plan is judged by, with optional targets. */
  keyLifts: KeyLift[];
  /** Daily steps habit (arcs); null = none. */
  stepsGoal: number | null;
  createdAt: number;
  updatedAt: number;
  workouts?: ProgramWorkout[];
}

/** Set kind. Only pure `working` drives PR/overload/ghost records; `drop` and
 * `failure` count toward volume like working but can never win a record. */
export const SET_TYPES = ['working', 'warmup', 'drop', 'failure'] as const;
export type SetType = (typeof SET_TYPES)[number];

export function isSetType(v: unknown): v is SetType {
  return typeof v === 'string' && (SET_TYPES as readonly string[]).includes(v);
}

export interface SetEntry {
  id: number;
  workoutLogId: number;
  exerciseId: number;
  setIndex: number;
  weight: number;
  reps: number;
  completed: boolean;
  restSeconds: number | null;
  /** Copied from template; NULL = solo exercise. */
  supersetGroup: number | null;
  /** Warm-up sets are excluded from coaching overload calculations. */
  setType?: SetType;
  /** Optional 1–10. Null means skipped; never required to complete a set. */
  rpe?: number | null;
  /** 'dirty' = the lifter marked broken form / forced reps. Null = not marked. */
  repQuality?: RepQuality | null;
  createdAt: number;
}

export interface WorkoutLog {
  id: number;
  templateId: number | null;
  name: string;
  startedAt: number;
  endedAt: number | null;
  durationSeconds: number;
  totalVolume: number;
  unit: Unit;
  notes: string;
  createdAt: number;
  updatedAt: number;
  /** Derived: true when endedAt is set. */
  isComplete: boolean;
  /** The same workout on the server; null until it has one. */
  uuid?: string | null;
  /** Gym this workout was logged at (gyms.uuid); null = untagged. */
  gymUuid?: string | null;
  /** Who sees this workout; null follows Privacy. */
  audience?: Audience | null;
  /** Joined sets (populated when requested). */
  sets?: SetEntry[];
}

/**
 * A place the user trains (#243). Bar and plates are in the gym's own unit
 * (`metric` → kg, `imperial` → lb): they describe real iron, not stored loads,
 * so they are not canonicalised to kg (§15 covers logged loads only).
 */
export interface Gym {
  id: number;
  uuid: string;
  name: string;
  unit: Unit;
  barWeight: number;
  /** Plate sizes this gym has, heaviest first, in the gym's unit. */
  plates: number[];
  sortOrder: number;
}

export interface WorkoutPhoto {
  id: number;
  workoutLogId: number;
  uri: string;
  sortOrder: number;
  createdAt: number;
}

/** Session photo joined to its finished workout — Progress week-vs-week compare. */
export interface ProgressPhoto {
  id: number;
  workoutLogId: number;
  /** Local file URI until cloud Storage (#109). */
  uri: string;
  sortOrder: number;
  createdAt: number;
  workoutName: string;
  startedAt: number;
  endedAt: number | null;
  templateId: number | null;
}

export interface UserProfile {
  id: number;
  name: string;
  goal: Goal;
  bodyweight: number | null;
  unit: Unit;
  experienceLevel: ExperienceLevel;
  onboardingCompleted: boolean;
  avatarUrl: string | null;
  updatedAt: number;
  /** Claimed on the server (claim_handle); null until claimed. */
  handle: string | null;
  bio: string;
  /** Local banner file (device only for now). */
  bannerUrl: string | null;
  accountVisibility: AccountVisibility;
  visibility: VisibilityMap;
  /** Exercise ref keys (`catalog:…` / `custom:…`), up to 3. */
  pinnedLifts: string[];
}

export interface Settings {
  unit: Unit;
  themeMode: ThemeMode;
  /** Brand accent (primary color). Independent of light/dark mode. */
  accentTheme: AccentTheme;
  hapticsEnabled: boolean;
  /** Play sound + haptic when the rest timer finishes. */
  restSoundEnabled: boolean;
  /** Auto-start the rest timer when a set is marked complete. */
  autoStartRest: boolean;
  /** Default rest between sets when adding an exercise to a session. */
  defaultRestSeconds: number;
  /** Show the warm-up set button in the session screen. */
  showWarmUpSets: boolean;
  /** Show optional RPE chips after a completed working set. */
  showRpe: boolean;
  /** Opt-in AI wording for coaching. Numbers still come from local rules. Default off. */
  aiExplanationsEnabled: boolean;
  /** The user turned on Health Connect reads (permissions are still the platform's). */
  healthConnectEnabled: boolean;
  /** Ask may read daily health aggregates (sleep, HRV, resting HR, steps). Off by default (G9). */
  healthInAskEnabled: boolean;
  /** Write finished workouts to Health Connect (opt-in, Android). */
  healthWriteWorkouts: boolean;
  /** workout_logs.updated_at already written to Health Connect. */
  healthWriteCursor: number;
  /** Oldest started_at to write: 30 days before opting in, so years of imports don't flood Health. */
  healthWriteFloor: number;
  /** What the calendar month grid encodes in day cell color. */
  calendarHeatMetric: CalendarHeatMetric;
  /** First day of the week for calendar grids. */
  weekStartsOn: WeekStartsOn;
  /** Keep the screen on while an active session is open. */
  keepScreenAwake: boolean;
  /** Leave weights and volume off the home screen widgets (this phone only). */
  widgetHideWeights: boolean;
  /** Opt-in local weekly workout reminders. */
  workoutRemindersEnabled: boolean;
  /** JS weekdays Sunday=0 … Saturday=6. */
  workoutReminderDays: number[];
  workoutReminderHour: number;
  workoutReminderMinute: number;
  /** Opt-in Sunday evening weekly digest notification. */
  weeklyDigestEnabled: boolean;
  weeklyDigestHour: number;
  weeklyDigestMinute: number;
  /** Opt-in monthly recap on the 1st (same time as the Sunday digest). */
  monthlyRecapEnabled: boolean;
  /** Opt-in "still training?" ping for sessions idle 25+ min. Default off. */
  abandonedNudgeEnabled: boolean;
  /** Opt-in late-week ping when a live streak has no session yet. Default off. */
  streakNudgeEnabled: boolean;
  /** Plan-day reminders, phase starts and the Sunday check-in (plans-nudges). */
  planRemindersEnabled: boolean;
  /** Product events for improving the app (contracts/telemetry/events.ts); on unless turned off. */
  usageEventsEnabled: boolean;
  /** Opt-in congrats ping for newly unlocked milestones. Default off. */
  milestoneNudgeEnabled: boolean;
  /** Which body metrics appear on the Measurements screen. */
  enabledBodyMetrics: BodyMetric[];
  /** Target finished sessions per week (consistency goal). 0 = off. */
  weeklyWorkoutGoal: number;
  /** Dismissed in-app announcement ids (#90). */
  dismissedAnnouncementIds: string[];
  /** Show last-session comparison on workout preview and live session. */
  showSessionGhost: boolean;
  /** Weeks and sessions in a row, on every screen. Synced. */
  showStreaks: boolean;
  /** The little character's look, or 'off' (contracts/visual/mascot). Synced. */
  mascot: MascotPref;
  /**
   * Per-exercise display unit, keyed by `exerciseRefKey`. Absent = follow
   * `unit`. Display only: stored loads are always kg (TECH-DECISIONS §15).
   */
  exerciseWeightUnits: Record<string, Unit>;
  /** Plateau fixes autonomy (synced account pref; PROGRESSION.md §6). */
  progressionAutonomy: ProgressionAutonomy;
  /** What a dumbbell weight means by default (contracts/coaching/dumbbell-load). */
  dumbbellLoadDefault: DumbbellLoad;
  /** Per-exercise dumbbell overrides, keyed by `exerciseRefKey`. */
  exerciseDumbbellLoads: Record<string, DumbbellLoad>;
  /** Per-exercise weight step in its display unit, keyed by `exerciseRefKey` (contracts/coaching/load-step). */
  exerciseWeightSteps: Record<string, number>;
  /** Built-in routines the user deleted; synced as their tombstone (#195). */
  hiddenSeedTemplates: number[];
  /** screenKey → section order/visibility (contracts/layout/sections). Synced. */
  sectionLayouts: Record<string, SectionLayout>;
  /** Exercise demonstration artwork source preference. */
  exerciseMediaStyle: ExerciseMediaStyle;
  /** Cycle illustration frames on the detail screen vs a single static pose. */
  exerciseMediaAnimation: ExerciseMediaAnimation;
  /** Dev-only forced media strategy; never synced, testing only. */
  devExerciseMediaOverride: DevExerciseMediaOverride;
}

/** Trackable body metrics on the Measurements screen. */
export type BodyMetric =
  | 'bodyweight'
  | 'arms'
  | 'chest'
  | 'waist'
  | 'hips'
  | 'thighs'
  | 'calves';

export const BODY_METRICS: BodyMetric[] = [
  'bodyweight',
  'arms',
  'chest',
  'waist',
  'hips',
  'thighs',
  'calves',
];

export const DEFAULT_ENABLED_BODY_METRICS: BodyMetric[] = [
  'bodyweight',
  'waist',
  'arms',
  'chest',
];

export function isBodyMetric(v: unknown): v is BodyMetric {
  return (
    v === 'bodyweight' ||
    v === 'arms' ||
    v === 'chest' ||
    v === 'waist' ||
    v === 'hips' ||
    v === 'thighs' ||
    v === 'calves'
  );
}

export interface BodyMeasurementEntry {
  id: number;
  metric: Exclude<BodyMetric, 'bodyweight'>;
  value: number;
  unit: string;
  recordedAt: number;
}

/** Month-view day coloring: presence (trained or not) or a load metric. */
export type CalendarHeatMetric = 'presence' | 'volume' | 'intensity' | 'reps';

/** Calendar / week-boundary preference. */
export type WeekStartsOn = 'sunday' | 'monday';

export const CALENDAR_HEAT_METRICS: CalendarHeatMetric[] = ['presence', 'volume', 'intensity', 'reps'];

export function isCalendarHeatMetric(v: unknown): v is CalendarHeatMetric {
  return v === 'presence' || v === 'volume' || v === 'intensity' || v === 'reps';
}

export function isWeekStartsOn(v: unknown): v is WeekStartsOn {
  return v === 'sunday' || v === 'monday';
}

/* ---- Query result shapes ---- */

export interface ExerciseHistoryRow {
  /** set_entries.id — the stable list key (set_index repeats across sessions). */
  setId: number;
  workoutLogId: number;
  workoutName: string;
  startedAt: number;
  setIndex: number;
  weight: number;
  reps: number;
  completed: boolean;
  rpe: number | null;
}

/** How a set beat a previous best. Session toasts and recaps use the celebration kinds. */
export type PrKind = 'heaviest_weight' | 'estimated_1rm' | 'rep_record' | 'volume_record';

export interface PR {
  exerciseId: number;
  exerciseName: string;
  maxWeight: number;
  maxReps: number;
  estimated1RM: number;
  bestSetVolume: number;
  achievedAt: number;
  /** Present when this row is a detected record (session/recap), not a leaderboard snapshot. */
  kinds?: PrKind[];
}

export interface WeeklyVolume {
  weekStart: string;
  volume: number;
  sessions: number;
}

export interface MuscleDistribution {
  muscle: MuscleGroup;
  sets: number;
  volume: number;
}

/** Insights window: week / 30 days / 3 months / year / all-time. */
export type ProgressRange = '1w' | '30d' | '3m' | '1y' | 'all';

export interface MonthlyVolume {
  month: string;
  volume: number;
  sessions: number;
}

/** The running week or month against the same days before (contracts/progress/so-far). */
export interface VolumeSoFar extends SoFar {
  period: SoFarPeriod;
  /** The compared day in words: "Thursday", "Nov 22". */
  byDay: string;
}

export interface ProgressStats {
  totalSessions: number;
  totalVolume: number;
  totalSets: number;
  streak: number;
  weeklyVolume: WeeklyVolume[];
  muscleDistribution: MuscleDistribution[];
  prs: PR[];
  /** Celebration PRs (heaviest or e1RM) across sessions — one per exercise per session. */
  prEventCount: number;
  lastSessionAt: number | null;
}

export interface DailyVolume {
  /** Local date, YYYY-MM-DD. */
  day: string;
  volume: number;
  sessions: number;
}

export interface PeriodStats {
  range: ProgressRange;
  sessions: number;
  totalVolume: number;
  totalSets: number;
  streak: number;
  weeklyVolume: WeeklyVolume[];
  /** Contiguous months (empty ones included) so the chart spans the range: 12 for `1y`, first log → now for `all`. */
  monthlyVolume: MonthlyVolume[];
  /** The last 7 days, oldest first, empty days included (`1w` chart). */
  dailyVolume: DailyVolume[];
  muscleDistribution: MuscleDistribution[];
  /** Equal-length window immediately before the selected range (empty for `all`). */
  previousMuscleDistribution: MuscleDistribution[];
  prs: PR[];
  volumeSoFar: VolumeSoFar;
}

/** Monday–Sunday training recap for reports + digests. */
export interface WeeklyRecap {
  weekStart: string;
  weekStartMs: number;
  weekEndMs: number;
  sessions: number;
  totalVolume: number;
  totalSets: number;
  streak: number;
  volumeDeltaPct: number | null;
  sessionsDeltaPct: number | null;
  prs: PR[];
  muscles: MuscleDistribution[];
  insightLine: string;
}

export interface TopExerciseStat {
  exerciseId: number;
  exerciseName: string;
  sets: number;
  volume: number;
}

/** Calendar-month training recap (previous-month v1 for Home promo). */
export interface MonthlyRecap {
  monthKey: string;
  monthStartMs: number;
  monthEndMs: number;
  sessions: number;
  totalVolume: number;
  totalSets: number;
  durationSeconds: number;
  streak: number;
  trainedDays: number;
  volumeDeltaPct: number | null;
  sessionsDeltaPct: number | null;
  previousSessions: number;
  previousVolume: number;
  previousSets: number;
  previousDurationSeconds: number;
  prs: PR[];
  muscles: MuscleDistribution[];
  previousMuscles: MuscleDistribution[];
  topExercises: TopExerciseStat[];
  /** Local midnight timestamps for days with ≥1 finished session. */
  trainedDayMs: number[];
  insightLine: string;
  /** Last 12 calendar months ending at this recap month (inclusive). */
  yearSeries: MonthSeriesPoint[];
}

export interface MonthSeriesPoint {
  monthKey: string;
  monthStartMs: number;
  label: string;
  sessions: number;
  durationSeconds: number;
  volume: number;
  sets: number;
}

export interface SearchHit {
  exercise: Exercise;
  /** Higher is more relevant. */
  score: number;
  /** Why it matched, for debugging/UX. */
  matchedOn: 'name' | 'alias' | 'muscle' | 'mixed' | 'equipment' | 'pattern' | 'category';
}

export interface Paginated<T> {
  items: T[];
  nextOffset: number | null;
}

/** Workout log with all sets and exercise info joined. */
export interface WorkoutLogWithDetails extends WorkoutLog {
  sets: SetEntry[];
  template?: WorkoutTemplate;
}

export interface FeedExercise {
  exerciseId: number;
  exerciseName: string;
  setCount: number;
  imageUrl: string | null;
  /** Cross-device key; resolves the per-exercise weight unit. */
  exerciseRefKey: string | null;
  /** Best working set (src/contracts/coaching/best-set.ts), weight in kg. */
  best: { weight: number; reps: number } | null;
  /** A celebration PR on this exercise in this workout. */
  isPr: boolean;
}

export interface FeedWorkoutLog extends WorkoutLog {
  /** In the order they were done. */
  exercises: FeedExercise[];
  prCount: number;
  /** Session photos in their own order; the first is the card's cover. */
  photos: WorkoutPhoto[];
}
