/**
 * Structured "why this weight?" reasons.
 *
 * Numbers are computed elsewhere (`suggestNextLoad` in ./overload, plus the
 * RPE and readiness adjustments). This module only *explains* a finished
 * suggestion: it maps the rule that fired to a stable id, records the
 * inputs that rule saw, and renders a deterministic sentence from a
 * template. It never changes a weight or rep count.
 *
 * Plateau / return-after-break are advisory signals layered on top: they
 * add a sentence, never a different number. Program-level deload comes from
 * `detectDeload` (./deload) and is wrapped by {@link buildDeloadReason}.
 */
import {
  detectPlateau as detectLiftPlateau,
  plateauSentence,
  sessionsWithoutImprovement as liftSessionsWithoutImprovement,
  PLATEAU_HISTORY,
  type LiftSession,
} from '@/contracts/coaching/progression';
import { trainingRule, type TrainingRule } from '@/contracts/coaching/training-rules';
import { formatWeight } from '@/db/calc';
import type { Unit } from '@/db/types';
import { stepAt, stepSource, type LoadSteps, type StepSource } from '@/contracts/coaching/load-step';
import { kgToDisplay } from '@/lib/units';
import { describeTargets } from './targets-text';
import {
  ALREADY_DELOADED_RATIO,
  COOLDOWN_DAYS,
  deloadSentence,
  MIN_STREAK_WEEKS,
  type DeloadSuggestion,
} from './deload';
import type { LastWorkingSet, ReadinessLevel, ReasonCode, TargetSet, TrainingSuggestion } from './types';

export const REASON_SCHEMA_VERSION = 1;

// Plateau rule lives in the shared contract so MCP, web and Ask agree (PROGRESSION.md).
export { PLATEAU_SESSIONS, PLATEAU_MIN_GAIN } from '@/contracts/coaching/progression';
/** Gap since the last session that earns a "coming back from a break" note. */
export const RETURN_AFTER_BREAK_DAYS = 21;
/** How many recent sessions callers should load per exercise for these checks. */
export const REASON_HISTORY_SESSIONS = PLATEAU_HISTORY;

const DAY_MS = 86_400_000;

export type CoachingRule =
  | 'first-time'
  | 'progress'
  | 'add-reps'
  | 'repeat'
  | 'clean-up'
  | 'comeback'
  | 'rpe-hold'
  | 'cut-short'
  | 'typo'
  | 'readiness'
  | 'deload'
  | 'plateau-reset';

export type CoachingSignalRule = 'plateau' | 'return-after-break';

export const RULE_LABEL: Record<CoachingRule | CoachingSignalRule, string> = {
  'first-time': 'First time',
  progress: 'Add weight',
  'add-reps': 'Add a rep',
  repeat: 'Repeat weight',
  'clean-up': 'Same again, clean',
  comeback: 'Back from a break: lighter',
  'rpe-hold': 'Hard last set: hold',
  'cut-short': 'Cut short: same weight',
  typo: 'Looks like a typo',
  readiness: 'Tired check-in: lighter',
  deload: 'Deload',
  'plateau-reset': 'Plateau reset',
  plateau: 'Plateau',
  'return-after-break': 'Back from a break',
};

/** Where each rule is written down (docs/decisions/TRAINING-RULES.md); null = no entry. */
const REGISTER_ID: Partial<Record<CoachingRule, string>> = {
  progress: 'reps-then-load',
  'add-reps': 'reps-then-load',
  repeat: 'reps-then-load',
  'clean-up': 'dirty-repeat',
  comeback: 'comeback',
  'rpe-hold': 'hard-last-set',
  'cut-short': 'cut-short',
  typo: 'typo',
};

export function registeredRule(rule: CoachingRule): TrainingRule | null {
  const id = REGISTER_ID[rule];
  return id ? trainingRule(id) : null;
}

/** One session's heaviest working set (newest first in arrays). */
export interface TopSetSample {
  startedAt: number;
  weight: number;
  reps: number;
  /** Total reps and dirty sets at that weight in the session, when known. */
  topReps?: number;
  topDirty?: number;
}

export interface CoachingSignal {
  rule: CoachingSignalRule;
  sentence: string;
}

export interface CoachingReasonInputs {
  lastSets: LastWorkingSet[];
  /** Sets ticked last time, the ones without a weight included. */
  lastTicked?: number;
  lastSessionAt: number | null;
  daysSinceLast: number | null;
  targetRepsMin: number;
  targetRepsMax: number;
  /** The routine's range, or the reps this person usually does. */
  rangeSource: 'routine' | 'usual';
  targetSets: number;
  /** Sets last session at or above the top of the rep range. */
  setsAtTarget: number;
  /** Consecutive recent sessions whose top set reached the top of the range. */
  sessionsAtTarget: number;
  /** The step up from last time's weight, in the exercise's display unit. */
  increment: number;
  incrementSource: StepSource;
  unit: Unit;
  unitSource: 'exercise' | 'global';
  readiness: ReadinessLevel | null;
  lastSetRpe: number | null;
}

export interface CoachingReason {
  version: typeof REASON_SCHEMA_VERSION;
  rule: CoachingRule;
  /** The overload reason code that produced the number. */
  sourceCode: ReasonCode | 'deload_week';
  ruleVersion: string;
  inputs: CoachingReasonInputs | null;
  output:
    | { kind: 'load'; weight: number; reps: number; sets: number; targets: TargetSet[] }
    | { kind: 'volume'; scale: number; weeksTrained: number };
  sentence: string;
  signals: CoachingSignal[];
}

const RULE_BY_CODE: Record<ReasonCode, CoachingRule> = {
  no_history: 'first-time',
  hit_rep_range_increase_load: 'progress',
  hold_weight_add_reps: 'add-reps',
  partial_miss_hold: 'repeat',
  clean_up: 'clean-up',
  comeback: 'comeback',
  high_rpe_hold: 'rpe-hold',
  cut_short: 'cut-short',
  typo_hold: 'typo',
  readiness_hold: 'readiness',
  plateau_reset: 'plateau-reset',
};

export function ruleForCode(code: ReasonCode): CoachingRule {
  return RULE_BY_CODE[code];
}

function sameWeight(sets: LastWorkingSet[]): boolean {
  if (sets.length === 0) return true;
  return sets.every((s) => Math.abs(s.weight - sets[0].weight) < 0.01);
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function whenPhrase(at: number | null, now: number): string {
  if (at == null) return 'last time';
  const days = Math.floor((startOfLocalDay(now) - startOfLocalDay(at)) / DAY_MS);
  if (days <= 0) return 'earlier today';
  if (days === 1) return 'yesterday';
  if (days < 7) return `on ${WEEKDAYS[new Date(at).getDay()]}`;
  return `${days} days ago`;
}

function startOfLocalDay(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** "3×8 at 80 kg", or "8, 8, 6 at 80 kg" when reps differ; mixed loads list each set. */
export function describeSets(sets: LastWorkingSet[], unit: Unit): string {
  if (sets.length === 0) return 'no working sets';
  if (!sameWeight(sets)) {
    return sets.map((s) => `${formatWeight(s.weight, unit)}×${s.reps}`).join(', ');
  }
  const w = formatWeight(sets[0].weight, unit);
  const reps = sets.map((s) => s.reps);
  if (reps.every((r) => r === reps[0])) return `${sets.length}×${reps[0]} at ${w}`;
  return `${reps.join(', ')} reps at ${w}`;
}

/** Deterministic sentence for a load suggestion. Only uses numbers in `inputs` / `output`. */
export function reasonSentence(
  rule: CoachingRule,
  inputs: CoachingReasonInputs,
  output: { weight: number; reps: number; sets?: readonly TargetSet[] },
  now: number,
): string {
  const { unit } = inputs;
  const last = describeSets(inputs.lastSets, unit);
  const when = whenPhrase(inputs.lastSessionAt, now);
  const next = describeTargets(output.sets?.length ? output.sets : [output], unit);
  // Each weight moves on its own; say so when the last session mixed them.
  const mixed = sameWeight(inputs.lastSets) ? '' : ' Each weight moves up on its own.';
  const range = `${inputs.targetRepsMin}–${inputs.targetRepsMax}`;
  const topWeight = inputs.lastSets.reduce((m, s) => Math.max(m, s.weight), 0);
  const delta = output.weight - topWeight;
  switch (rule) {
    case 'first-time':
      return `No working sets logged yet, so aim for ${inputs.targetRepsMin} reps with a weight you can control.`;
    case 'progress':
      return `You did ${last} ${when}, reaching the top of your ${range} range, so add ${formatWeight(delta, unit)}: ${next}.${mixed}`;
    case 'add-reps':
      return `You did ${last} ${when}, inside your ${range} range, so keep the weight and add a rep: ${next}.${mixed}`;
    case 'repeat':
      return `You did ${last} ${when}; not every set reached ${inputs.targetRepsMin} reps, so keep the weight and build the reps: ${next}.${mixed}`;
    case 'clean-up':
      return `You did ${last} ${when} with some dirty reps, so do the same again, clean: ${next}.`;
    case 'comeback':
      return `You did ${last} ${when}. After a break that long, start a little lighter: ${next}.`;
    case 'rpe-hold':
      return `You did ${last} ${when} and rated the last set RPE ${inputs.lastSetRpe}, so do the same again before adding weight: ${next}.`;
    case 'cut-short':
      if ((inputs.lastTicked ?? 0) > inputs.lastSets.length) {
        return `You did ${inputs.lastTicked} of ${inputs.targetSets} sets ${when}, but only ${inputs.lastSets.length} ${inputs.lastSets.length === 1 ? 'has' : 'have'} a weight (${last}), so keep the weight: ${next}.`;
      }
      return `You did ${inputs.lastSets.length} of ${inputs.targetSets} sets ${when} (${last}), so keep the weight and do them all: ${next}.`;
    case 'typo':
      return `You did ${last} ${when}. ${formatWeight(topWeight, unit)} looks like a typo, so it is left out: ${next}. You can fix it in that workout.`;
    case 'readiness':
      return `You did ${last} ${when}, but checked in tired today, so go a little lighter: ${next}.`;
    case 'deload':
      return `Lighter week suggested: ${next}.`;
    case 'plateau-reset':
      return `You applied a plateau reset after ${last} ${when}, so drop to ${next} this session and build back past it.`;
  }
}

function toLift(history: TopSetSample[]): LiftSession[] {
  return history.map((h) => ({ at: h.startedAt, weightKg: h.weight, reps: h.reps, topReps: h.topReps, topDirty: h.topDirty }));
}

/** Consecutive sessions (newest first) without beating the best before them. */
export function sessionsWithoutImprovement(history: TopSetSample[]): number {
  return liftSessionsWithoutImprovement(toLift(history));
}

/** Conservative plateau check (shared contract rule). */
export function detectPlateau(history: TopSetSample[]): { sessions: number } | null {
  return detectLiftPlateau(toLift(history).slice(0, REASON_HISTORY_SESSIONS));
}

/** {@link detectPlateau} as a displayable signal (exercise detail, Progress "Stalled lifts"). */
export function plateauSignal(history: TopSetSample[]): CoachingSignal | null {
  const plateau = detectPlateau(history);
  if (!plateau) return null;
  return { rule: 'plateau', sentence: plateauSentence(plateau.sessions) };
}

export function sessionsAtTarget(history: TopSetSample[], targetRepsMax: number): number {
  let n = 0;
  for (const h of history) {
    if (h.reps < targetRepsMax) break;
    n++;
  }
  return n;
}

export interface ExplainContext {
  lastSets: LastWorkingSet[];
  lastTicked?: number;
  /** Recent sessions' top sets, newest first. May be empty. */
  history: TopSetSample[];
  targetRepsMin: number;
  targetRepsMax: number;
  /** Omitted = the routine's. */
  rangeSource?: 'routine' | 'usual';
  unit: Unit;
  unitSource: 'exercise' | 'global';
  readiness: ReadinessLevel | null | undefined;
  now: number;
  /** The lift's steps (contracts/coaching/load-step); omitted = standard. */
  increment?: LoadSteps;
}

/** Attach a reason to an already computed suggestion. Pure; does not touch weight/reps. */
export function explainSuggestion(s: TrainingSuggestion, ctx: ExplainContext): CoachingReason {
  const lastSets = ctx.lastSets.filter((x) => x.weight > 0 && x.reps > 0);
  const lastSessionAt = ctx.history[0]?.startedAt ?? null;
  const daysSinceLast =
    lastSessionAt == null ? null : Math.max(0, Math.floor((ctx.now - lastSessionAt) / DAY_MS));
  // A dirty set only counts as a 10; nobody rated it, so never show one.
  const lastSet = lastSets.at(-1);
  const lastRpe = lastSet && !lastSet.dirty ? lastSet.rpe ?? null : null;
  const topShown = kgToDisplay(Math.max(0, ...lastSets.map((x) => x.weight)), ctx.unit);
  const inputs: CoachingReasonInputs = {
    lastSets,
    lastTicked: ctx.lastTicked,
    lastSessionAt,
    daysSinceLast,
    targetRepsMin: ctx.targetRepsMin,
    targetRepsMax: ctx.targetRepsMax,
    rangeSource: ctx.rangeSource ?? 'routine',
    targetSets: s.targetSets,
    setsAtTarget: lastSets.filter((x) => x.reps >= ctx.targetRepsMax).length,
    sessionsAtTarget: sessionsAtTarget(ctx.history, ctx.targetRepsMax),
    increment: stepAt(topShown, ctx.unit, ctx.increment, 1),
    incrementSource: stepSource(topShown, ctx.increment ?? {}),
    unit: ctx.unit,
    unitSource: ctx.unitSource,
    readiness: ctx.readiness ?? null,
    lastSetRpe: lastRpe,
  };
  const rule = ruleForCode(s.reasonCode);
  const signals: CoachingSignal[] = [];
  if (rule !== 'comeback' && daysSinceLast != null && daysSinceLast >= RETURN_AFTER_BREAK_DAYS) {
    signals.push({
      rule: 'return-after-break',
      sentence: `Your last session was ${daysSinceLast} days ago. Start lighter if it feels heavy.`,
    });
  }
  const plateau = rule === 'progress' ? null : plateauSignal(ctx.history);
  if (plateau) signals.push(plateau);
  return {
    version: REASON_SCHEMA_VERSION,
    rule,
    sourceCode: s.reasonCode,
    ruleVersion: s.ruleVersion,
    inputs,
    output: { kind: 'load', weight: s.weight, reps: s.reps, sets: s.targetSets, targets: s.sets },
    sentence: reasonSentence(rule, inputs, s, ctx.now),
    signals,
  };
}

/** Program-level deload (from `detectDeload`) as a reason with rule `deload`. */
export function buildDeloadReason(d: DeloadSuggestion, ruleVersion: string): CoachingReason {
  return {
    version: REASON_SCHEMA_VERSION,
    rule: 'deload',
    sourceCode: 'deload_week',
    ruleVersion,
    inputs: null,
    output: { kind: 'volume', scale: d.volumeScale, weeksTrained: d.weeksTrained },
    sentence: deloadSentence(d),
    signals: [],
  };
}

/** One labelled input behind a reason, for "why?" lists. */
export interface ReasonInputRow {
  label: string;
  value: string;
}

export interface DeloadReasonDetail {
  reason: CoachingReason;
  inputs: ReasonInputRow[];
  /** Plain-language statement of the rule that fired. */
  rule: string;
}

/** Deload reason plus the inputs and rule it came from, for the deload screen. */
export function deloadReasonDetail(d: DeloadSuggestion, ruleVersion: string): DeloadReasonDetail {
  const reason = buildDeloadReason(d, ruleVersion);
  const pct = Math.round(d.volumeScale * 100);
  return {
    reason,
    inputs: [
      { label: 'Training weeks in a row', value: String(d.weeksTrained) },
      { label: 'Suggested from', value: `${MIN_STREAK_WEEKS} weeks` },
      { label: 'Working sets for one week', value: `About ${pct}%` },
    ],
    rule: `${RULE_LABEL.deload} (rules ${ruleVersion}): suggested after ${MIN_STREAK_WEEKS} or more training weeks in a row, unless one of the last three weeks had only one workout, last week was already at or under ${Math.round(ALREADY_DELOADED_RATIO * 100)}% of your recent volume or you applied a deload in the last ${COOLDOWN_DAYS} days.`,
  };
}
