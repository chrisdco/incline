import type { LoadSteps, StepRule } from '@/contracts/coaching/load-step';
import type { Unit } from '@/db/types';
import type { CoachingReason } from './reason';

export const COACHING_RULE_VERSION = '1.6.0';

export type ReasonCode =
  | 'no_history'
  | 'hold_weight_add_reps'
  | 'hit_rep_range_increase_load'
  | 'partial_miss_hold'
  /** A dirty set last time: same weight and reps, clean. */
  | 'clean_up'
  /** Weeks away from the lift: start lighter. */
  | 'comeback'
  /** Most planned sets were not done: same weight. */
  | 'cut_short'
  /** A weight far beyond every recent session: aim from the others. */
  | 'typo_hold'
  | 'high_rpe_hold'
  | 'readiness_hold'
  /** An applied plateau reset (PROGRESSION.md §3): this session only. */
  | 'plateau_reset'
  /** A weight their coach set, for one workout (contracts/people/suggestions). */
  | 'coach_weight';

export type InsightSeverity = 'info' | 'success' | 'warning';

export type CoachingInsightKind =
  | 'overload_ready'
  | 'recovery_gap'
  | 'muscle_balance'
  | 'volume_trend'
  | 'weekly_goal'
  | 'post_session'
  | 'deload'
  | 'fatigue'
  | 'program_plan'
  | 'plateau';

export interface TargetSet {
  weight: number;
  reps: number;
}

export interface TrainingSuggestion {
  exerciseId: number;
  exerciseName: string;
  /** The heaviest target set; `sets` has them all. */
  weight: number;
  reps: number;
  /** One target per planned working set, in order. Empty with no history. */
  sets: TargetSet[];
  targetSets: number;
  reasonCode: ReasonCode;
  reasonText: string;
  ruleVersion: string;
  /** Structured "why" (rule, inputs, sentence). Explains `weight`/`reps`; never changes them. */
  reason?: CoachingReason;
  /** Their coach set this weight; `instead` is what Incline would have said. */
  coach?: { from: string; suggestion: string; ref: string; instead: TrainingSuggestion };
  /** How far a step goes for this lift, for a drop or a lighter set today. */
  steps?: LoadSteps;
}

export interface CoachingInsight {
  id: string;
  kind: CoachingInsightKind;
  severity: InsightSeverity;
  title: string;
  body: string;
  href?: string;
  ruleVersion: string;
}

export interface LastWorkingSet {
  weight: number;
  reps: number;
  /** Optional 1–10. Missing means coaching ignores RPE for this session. */
  rpe?: number | null;
  /** Marked "dirty reps": form broke. Its RPE arrives already raised to 10. */
  dirty?: boolean;
}

export type ReadinessLevel = 'fresh' | 'ok' | 'tired';

export interface OverloadInput {
  exerciseId: number;
  exerciseName: string;
  lastWorkingSets: LastWorkingSet[];
  /** Sets ticked last time, the ones without a weight included. */
  lastTicked?: number;
  /** Heaviest set of each session before the last, newest first (typo check). */
  before?: { weight: number; reps: number }[];
  targetRepsMin: number;
  targetRepsMax: number;
  targetSets: number;
  unit: Unit;
  /** `tired` when they chose to go lighter today; the other levels change no weight. */
  readiness?: ReadinessLevel | null;
  /** How far one step goes for this lift (contracts/coaching/load-step); omitted = standard plates. */
  increment?: StepRule;
  /** When the last session was, and now: weeks away start lighter. */
  lastAt?: number | null;
  now?: number;
}
