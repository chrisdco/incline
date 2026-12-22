/**
 * Tool output shapers shared by every implementation of the read tools: the
 * MCP server (Supabase rows) and in-app chat (device SQLite). Each source
 * normalizes its rows to `NormSet` / `NormWorkout`; the numbers and field
 * names a model sees then come from one place, so an answer in Claude and an
 * answer in Ask can't drift (AI-CHAT §3A.3).
 */
import {
  DEFAULT_ACCOUNT_VISIBILITY,
  describeVisibility,
  isAccountVisibility,
  resolveVisibility,
  type AccountVisibility,
  type Audience,
} from '../social/visibility';
import { DUMBBELL_LOAD_MEANING, type DumbbellLoad } from '../coaching/dumbbell-load';
import { argText, estimate1rm, KG_PER_LB, rankExercises, toUnit, unitLabel, weeklyMuscleSets, type ExerciseCandidate, type Unit } from './tools';
import { reviewMuscleSets } from '../coaching/muscle-review';
import { exerciseProgress } from '../progress/exercise-progress';
import { asRepQuality } from '../coaching/rep-quality';
import { TRAINING } from '../coaching/training-rules';
import {
  assessProposal,
  findPlateaus,
  REMEDIES,
  type Assessment,
  type Remedy,
  formatLoad,
  latestDecisions,
  PROGRESSION_HISTORY,
  PROGRESSION_RULE_VERSION,
  type LiftHistory,
  type LiftSession,
  type PlateauFinding,
  type ProgressionDecision,
  type RemedyPlan,
} from '../coaching/progression';
import type { PlanExperience } from '../plans/rules';
import { changelog, kindOf, levelOf, WHATS_NEW, type WhatsNewItem } from '../releases/whats-new';

/** One completed set, source-agnostic. Weights in kg. */
export interface NormSet {
  logId: string;
  /** ISO timestamp of the workout start. */
  startedAt: string;
  /** Stable exercise key within one source. */
  exerciseKey: string;
  exercise: string;
  weightKg: number;
  reps: number;
  primaryMuscle: string | null;
  secondaryMuscles: readonly string[];
  /** Logged RPE, when the source has it. */
  rpe?: number | null;
  /** Marked "dirty reps" (form broke). */
  dirty?: boolean;
  /** `working` / `warmup` / …; missing = working. */
  setType?: string | null;
}

export interface NormWorkout {
  id: string;
  name: string;
  startedAt: string;
  durationSeconds: number;
  volumeKg: number;
  completedSets: number;
}

export const PR_NOTE = 'Estimated 1RM uses the Epley formula on sets of 12 reps or fewer.';

export function shapePersonalRecords(sets: readonly NormSet[], unit: Unit, limit: number) {
  const best = new Map<string, { name: string; e1rm: number; e1rmDate: string; heaviest: number; heaviestReps: number; heaviestDate: string }>();
  for (const s of sets) {
    if (!(s.weightKg > 0)) continue;
    const e = estimate1rm(s.weightKg, s.reps) ?? 0;
    const cur = best.get(s.exerciseKey) ?? { name: s.exercise, e1rm: 0, e1rmDate: s.startedAt, heaviest: 0, heaviestReps: 0, heaviestDate: s.startedAt };
    if (e > cur.e1rm) Object.assign(cur, { e1rm: e, e1rmDate: s.startedAt });
    // Same weight again: keep the set with more reps (TRAINING-RULES.md "A record is a set you did").
    if (s.weightKg > cur.heaviest || (s.weightKg === cur.heaviest && s.reps > cur.heaviestReps)) Object.assign(cur, { heaviest: s.weightKg, heaviestReps: s.reps, heaviestDate: s.startedAt });
    best.set(s.exerciseKey, cur);
  }
  const list = [...best.values()].sort((a, b) => b.e1rm - a.e1rm).slice(0, limit);
  return {
    unit: unitLabel(unit),
    records: list.map((r) => ({
      exercise: r.name,
      estimated_1rm: r.e1rm ? toUnit(r.e1rm, unit) : null,
      estimated_1rm_date: r.e1rm ? r.e1rmDate : null,
      heaviest_set: `${toUnit(r.heaviest, unit)} x ${r.heaviestReps}`,
      heaviest_date: r.heaviestDate,
    })),
    note: PR_NOTE,
  };
}

/** `weight_is` for dumbbell exercises (what the number means); nothing otherwise. */
export function weightIsField(load: DumbbellLoad | null | undefined): { weight_is?: string } {
  return load ? { weight_is: DUMBBELL_LOAD_MEANING[load] } : {};
}

/** One set of a workout, already in log order. Same input from SQLite (Ask) and Supabase (MCP). */
export interface WorkoutDetailSet {
  /** Groups sets by exercise ('catalog:…' / 'custom:…', or any stable id). */
  exerciseKey: string;
  exercise: string;
  weightKg: number;
  reps: number;
  completed: boolean;
  setType?: string | null;
  repQuality?: string | null;
}

/** get_workout: every set grouped by exercise. `loadOf` gives a dumbbell exercise's weight_is. */
export function shapeWorkoutDetail(
  log: { id: string; name: string; startedAt: string; durationSeconds: number | null; volumeKg: number | null; notes: string | null },
  sets: readonly WorkoutDetailSet[],
  unit: Unit,
  loadOf: (exerciseKey: string) => DumbbellLoad | null = () => null,
) {
  type Out = { weight: number; reps: number; done: boolean; type?: string; dirty?: true };
  const groups = new Map<string, { exercise: string; weight_is?: string; sets: Out[] }>();
  for (const s of sets) {
    let g = groups.get(s.exerciseKey);
    if (!g) {
      g = { exercise: s.exercise, ...weightIsField(loadOf(s.exerciseKey)), sets: [] };
      groups.set(s.exerciseKey, g);
    }
    g.sets.push({
      weight: toUnit(s.weightKg, unit),
      reps: s.reps,
      done: s.completed,
      ...(s.setType && s.setType !== 'working' ? { type: s.setType } : {}),
      ...(asRepQuality(s.repQuality) === 'dirty' ? { dirty: true as const } : {}),
    });
  }
  return {
    id: log.id,
    name: log.name,
    date: log.startedAt,
    minutes: Math.round((log.durationSeconds ?? 0) / 60),
    volume: toUnit(log.volumeKg ?? 0, unit),
    unit: unitLabel(unit),
    notes: log.notes || undefined,
    exercises: [...groups.values()],
  };
}

/** `sets` already filtered to one exercise. */
export function shapeExerciseHistory(
  exercise: string,
  sets: readonly NormSet[],
  unit: Unit,
  limit: number,
  /** Dumbbell exercises: what the logged number means (resolveDumbbellLoad). */
  dumbbellLoad: DumbbellLoad | null = null,
  now: number = Date.now(),
) {
  const byLog = new Map<string, { date: string; best: { weight: number; reps: number }; e1rm: number | null; sets: number }>();
  for (const s of sets) {
    const cur = byLog.get(s.logId) ?? { date: s.startedAt, best: { weight: 0, reps: 0 }, e1rm: null, sets: 0 };
    cur.sets++;
    const e = estimate1rm(s.weightKg, s.reps);
    if (e !== null && (cur.e1rm === null || e > cur.e1rm)) cur.e1rm = e;
    if (s.weightKg > cur.best.weight || (s.weightKg === cur.best.weight && s.reps > cur.best.reps)) cur.best = { weight: s.weightKg, reps: s.reps };
    byLog.set(s.logId, cur);
  }
  const sessions = [...byLog.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, limit);
  return {
    exercise,
    unit: unitLabel(unit),
    ...weightIsField(dumbbellLoad),
    sessions: sessions.map((s) => ({
      date: s.date,
      sets: s.sets,
      best_set: `${toUnit(s.best.weight, unit)} x ${s.best.reps}`,
      estimated_1rm: s.e1rm === null ? null : toUnit(s.e1rm, unit),
    })),
    progress: shapeLiftProgress(sets, unit, now),
  };
}

/**
 * The exercise Progress tab's headline for the last 3 months, from the same
 * contract (progress/exercise-progress), so Claude and Ask quote the numbers
 * the app shows.
 */
function shapeLiftProgress(sets: readonly NormSet[], unit: Unit, now: number) {
  const lift = sets.filter(isWorkingSet).map((s) => ({ date: s.startedAt.slice(0, 10), weightKg: s.weightKg, reps: s.reps }));
  const p = exerciseProgress(lift, '3m', new Date(now).toISOString().slice(0, 10));
  return {
    range: 'last 3 months',
    sessions: p.overview.sessions,
    best_estimated_1rm: p.overview.bestE1rm > 0 ? toUnit(p.overview.bestE1rm, unit) : null,
    change_vs_previous_3_months: p.overview.changeKg === null ? null : toUnit(p.overview.changeKg, unit),
    best_weight_by_reps: p.repBests.map((r) => ({ reps: `${r.reps}+`, weight: toUnit(r.weightKg, unit), date: r.date })),
    records: p.records.map((r) => ({ date: r.date, set: `${toUnit(r.weightKg, unit)} x ${r.reps}`, estimated_1rm: toUnit(r.e1rm, unit) })),
  };
}

/**
 * Sets that count toward muscle volume everywhere (app, web dashboard, MCP,
 * Ask): completed working sets with reps. Warm-ups don't build volume.
 */
export const isWorkingSet = (s: Pick<NormSet, 'setType' | 'reps'>): boolean => (!s.setType || s.setType === 'working') && s.reps > 0;

export function shapeTrainingSummary(sets: readonly NormSet[], weeks: number, now: number) {
  const sessionWeeks = Array.from({ length: weeks }, () => new Set<string>());
  for (const s of sets) {
    const w = Math.floor((now - Date.parse(s.startedAt)) / (7 * 86_400_000));
    if (w >= 0 && w < weeks) sessionWeeks[w]!.add(s.logId);
  }
  const perMuscle = weeklyMuscleSets(
    sets
      .filter(isWorkingSet)
      .map((s) => ({ startedAt: s.startedAt, primaryMuscle: s.primaryMuscle, secondaryMuscles: [...s.secondaryMuscles] })),
    weeks,
    now,
  );
  const avg = (xs: number[]) => Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10;
  return {
    weeks,
    week_order: 'index 0 = the last 7 days, 1 = the 7 days before, …',
    sessions_per_week: sessionWeeks.map((s) => s.size),
    sets_per_muscle_per_week: Object.fromEntries(
      Object.entries(perMuscle)
        .sort((a, b) => avg(b[1]) - avg(a[1]))
        .map(([m, xs]) => [m, { weekly: xs.map((x) => Math.round(x * 10) / 10), average: avg(xs) }]),
    ),
    // Same rules as the app's Muscle distribution review (contracts/coaching).
    review: reviewMuscleSets({
      weeks,
      current: Object.entries(perMuscle).map(([muscle, xs]) => ({ muscle, sets: xs.reduce((t, x) => t + x, 0) })),
      previous: [],
    }),
    note: 'Completed working sets only (warm-ups and empty sets are not counted). Primary muscle counts 1, each secondary 0.5. review: deterministic coaching points (act > watch > good).',
  };
}

export function shapeWorkoutList(workouts: readonly NormWorkout[], unit: Unit) {
  return {
    unit: unitLabel(unit),
    workouts: workouts.map((l) => ({
      id: l.id,
      name: l.name,
      date: l.startedAt,
      minutes: Math.round(l.durationSeconds / 60),
      completed_sets: l.completedSets,
      volume: toUnit(l.volumeKg, unit),
    })),
  };
}

export function clampWeeks(raw: unknown): number {
  return Math.min(12, Math.max(1, Math.round(Number(raw ?? 4)) || 4));
}

// ---------- progression (PROGRESSION.md) ----------

/** Early builds synced bundled exercises as `seed_N`; current ones as `seed:N`. */
export function normalizeRefKey(key: string): string {
  return key.replace(/^catalog:seed_(\d+)$/, 'catalog:seed:$1');
}

/** One history per lift: each session's heaviest working set, newest first. */
export function liftHistories(sets: readonly NormSet[], perLift = PROGRESSION_HISTORY): LiftHistory[] {
  type Acc = { name: string; muscle: string | null; logs: Map<string, LiftSession> };
  const lifts = new Map<string, Acc>();
  for (const s of sets) {
    if (s.setType && s.setType !== 'working') continue;
    if (!(s.weightKg > 0) || !(s.reps > 0)) continue;
    const key = normalizeRefKey(s.exerciseKey);
    const acc = lifts.get(key) ?? { name: s.exercise, muscle: s.primaryMuscle, logs: new Map() };
    const at = Date.parse(s.startedAt);
    const cur = acc.logs.get(s.logId);
    if (!cur) acc.logs.set(s.logId, { at, weightKg: s.weightKg, reps: s.reps, rpe: s.rpe ?? null, topReps: s.reps, topDirty: s.dirty ? 1 : 0, sets: 1 });
    else {
      cur.sets = (cur.sets ?? 0) + 1;
      if (s.weightKg > cur.weightKg) {
        Object.assign(cur, { weightKg: s.weightKg, reps: s.reps, rpe: s.rpe ?? null, topReps: s.reps, topDirty: s.dirty ? 1 : 0 });
      } else if (s.weightKg === cur.weightKg) {
        cur.topReps = (cur.topReps ?? 0) + s.reps;
        cur.topDirty = (cur.topDirty ?? 0) + (s.dirty ? 1 : 0);
        if (s.reps > cur.reps) Object.assign(cur, { reps: s.reps, rpe: s.rpe ?? null });
      }
    }
    lifts.set(key, acc);
  }
  return [...lifts.entries()].map(([key, a]) => ({
    key,
    name: a.name,
    muscle: a.muscle,
    sessions: [...a.logs.values()].sort((x, y) => y.at - x.at).slice(0, perLift),
  }));
}

/** Weeks in a row (ending this week or last) with at least one workout. */
export function trainingStreakWeeks(sets: readonly NormSet[], now: number): number {
  const weeks = new Set<number>();
  for (const s of sets) weeks.add(Math.floor((now - Date.parse(s.startedAt)) / (7 * 86_400_000)));
  let w = weeks.has(0) ? 0 : 1;
  let n = 0;
  while (weeks.has(w)) {
    n++;
    w++;
  }
  return n;
}

/** Longest run of days without a workout that touches the last 4 weeks (up to now). */
export function longestBreakDays(sets: readonly NormSet[], now: number): number {
  const from = now - TRAINING.breakWindowDays * 86_400_000;
  const at = [...new Set(sets.map((s) => Date.parse(s.startedAt)))].filter((t) => t <= now).sort((a, b) => a - b);
  let longest = 0;
  for (let i = 0; i < at.length; i++) {
    const end = at[i + 1] ?? now;
    if (end >= from) longest = Math.max(longest, end - at[i]!);
  }
  return Math.floor(longest / 86_400_000);
}

/** Average weekly fractional sets per muscle over the last `weeks` weeks (working sets). */
export function averageMuscleSets(sets: readonly NormSet[], weeks: number, now: number): Record<string, number> {
  const per = weeklyMuscleSets(
    sets
      .filter(isWorkingSet)
      .map((s) => ({ startedAt: s.startedAt, primaryMuscle: s.primaryMuscle, secondaryMuscles: [...s.secondaryMuscles] })),
    weeks,
    now,
  );
  return Object.fromEntries(Object.entries(per).map(([m, xs]) => [m, xs.reduce((a, b) => a + b, 0) / weeks]));
}

export interface ProgressionInputs {
  unit: Unit;
  experience: PlanExperience;
  decisions: readonly ProgressionDecision[];
  now: number;
  /** Device-only deload record (the app's deload screen); decisions cover the rest. */
  lastDeloadAt?: number | null;
}

/** Findings from normalized sets: the one entry point every surface uses. */
export function progressionFindings(sets: readonly NormSet[], inp: ProgressionInputs): PlateauFinding[] {
  const decisions = inp.decisions.map((d) => ({ ...d, exerciseKey: normalizeRefKey(d.exerciseKey) }));
  const deloads = decisions.filter((d) => d.remedy === 'deload' && (d.status === 'applied' || d.status === 'done')).map((d) => d.createdAt);
  const lastDeloadAt = Math.max(inp.lastDeloadAt ?? 0, ...deloads, 0) || null;
  return findPlateaus(liftHistories(sets), {
    now: inp.now,
    unit: inp.unit,
    experience: inp.experience,
    weeklyMuscleSets: averageMuscleSets(sets, 4, inp.now),
    trainingStreakWeeks: trainingStreakWeeks(sets, inp.now),
    longestBreakDays: longestBreakDays(sets, inp.now),
    lastDeloadAt,
    decisions,
  });
}

/** One-line change text ("3 → 4 sets"), display unit. */
export function planText(plan: RemedyPlan | null, unit: Unit): string | null {
  if (!plan) return null;
  switch (plan.remedy) {
    case 'reset':
      return `reset to ${formatLoad(plan.weightKg, unit)} (from ${formatLoad(plan.fromKg, unit)})`;
    case 'add_set':
      return `${plan.fromSets} → ${plan.sets} sets`;
    case 'rep_range':
      return `${plan.fromMin}–${plan.fromMax} → ${plan.min}–${plan.max} reps`;
    case 'swap':
      return plan.substituteName ? `swap to ${plan.substituteName}` : 'swap to a close variation';
    case 'deload':
      return `deload week at ${Math.round(plan.scale * 100)}% of sets`;
  }
}

/** Tool output (MCP get_progression_review, Ask): findings + recent decisions, display unit. */
export function shapeProgressionReview(sets: readonly NormSet[], inp: ProgressionInputs & { autonomy?: string }) {
  const findings = progressionFindings(sets, inp);
  const u = inp.unit;
  const decided = [...latestDecisions(inp.decisions).values()]
    .filter((d) => inp.now - d.createdAt < 60 * 86_400_000)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 10);
  const fixOut = (o: PlateauFinding['fix']) => ({
    remedy: o.plan.remedy,
    plan: o.plan,
    summary: o.sentence,
    evidence: `${o.evidence.grade}: ${o.evidence.basis} (${o.evidence.source})`,
    low_risk: o.lowRisk,
  });
  return {
    unit: unitLabel(u),
    rule_version: PROGRESSION_RULE_VERSION,
    stalled: findings.map((f) => ({
      exercise: f.name,
      exercise_ref: f.exerciseKey,
      sessions_without_progress: f.sessions,
      best_set: `${toUnit(f.best.weightKg, u)} x ${f.best.reps}`,
      last_trained: new Date(f.lastAt).toISOString(),
      status: f.status,
      cause: f.cause,
      why: f.causeText,
      incline_fix: fixOut(f.fix),
      alternatives: f.alternatives.map(fixOut),
    })),
    decisions: decided.map((d) => ({
      exercise_ref: d.exerciseKey,
      remedy: d.remedy,
      change: planText(d.params, u),
      status: d.status,
      by: d.source,
      date: new Date(d.createdAt).toISOString(),
      rationale: d.rationale || undefined,
    })),
    autonomy: inp.autonomy,
    note:
      "Plateau = 4 sessions in a row without beating the best estimated 1RM before them. incline_fix is Incline's evidence-graded default, not a mandate: you may suggest a different fix (propose_progression_change); the user chooses. Don't re-suggest a lift whose status is proposed or applied.",
  };
}

// ---------- proposals (MCP propose_progression_change, Ask) ----------

export interface ProgressionProposalArgs {
  exercise: string;
  remedy: Remedy;
  weight: number | null;
  sets: number | null;
  repsMin: number | null;
  repsMax: number | null;
  substitute: string | null;
  rationale: string;
}

export const MAX_RATIONALE = 300;

export function parseProgressionProposal(args: Record<string, unknown>): { ok: true; value: ProgressionProposalArgs } | { ok: false; error: string } {
  const exercise = argText(args, 'exercise', 80);
  if (!exercise) return { ok: false, error: 'exercise is required' };
  const remedy = args.remedy;
  if (typeof remedy !== 'string' || !(REMEDIES as readonly string[]).includes(remedy)) {
    return { ok: false, error: `remedy must be one of ${REMEDIES.join(', ')}` };
  }
  const rationale = argText(args, 'rationale', MAX_RATIONALE);
  if (!rationale) return { ok: false, error: 'rationale is required (why, in a sentence or two)' };
  const num = (k: string) => (typeof args[k] === 'number' && Number.isFinite(args[k]) ? (args[k] as number) : null);
  return {
    ok: true,
    value: {
      exercise,
      remedy: remedy as Remedy,
      weight: num('weight'),
      sets: num('sets'),
      repsMin: num('reps_min'),
      repsMax: num('reps_max'),
      substitute: argText(args, 'substitute', 80) ?? null,
      rationale,
    },
  };
}

/** The logged lift a proposal names (best name match among recent lifts). */
export function matchLift(name: string, lifts: readonly LiftHistory[]): LiftHistory | null {
  const cands: ExerciseCandidate[] = lifts.map((l) => ({
    ref: { refType: 'catalog', externalId: l.key },
    name: l.name,
    aliases: [],
    primaryMuscle: l.muscle ?? '',
    secondaryMuscles: [],
    equipment: '',
  }));
  const hit = rankExercises(name, cands, 1)[0];
  return hit ? (lifts.find((l) => l.key === (hit.ref as { externalId: string }).externalId) ?? null) : null;
}

/**
 * Turn proposal args into a plan for one lift and assess it against the
 * house rule. `substitute` is the host's resolution of `args.substitute`.
 */
export function buildProposal(
  args: ProgressionProposalArgs,
  lift: LiftHistory,
  finding: PlateauFinding | null,
  unit: Unit,
  substitute: { key: string; name: string } | null,
): { ok: true; plan: RemedyPlan; assessment: Assessment } | { ok: false; error: string } {
  const last = lift.sessions[0];
  if (!last) return { ok: false, error: `No logged sets for ${lift.name}` };
  const current = { topKg: last.weightKg, sets: last.sets ?? null };
  const house = finding ? [finding.fix, ...finding.alternatives].find((o) => o.plan.remedy === args.remedy)?.plan : undefined;
  let plan: RemedyPlan;
  switch (args.remedy) {
    case 'reset': {
      const kg = args.weight != null ? (unit === 'imperial' ? args.weight * KG_PER_LB : args.weight) : house?.remedy === 'reset' ? house.weightKg : null;
      if (kg == null) return { ok: false, error: 'reset needs weight (the new top load)' };
      plan = { remedy: 'reset', weightKg: Math.round(kg * 1000) / 1000, fromKg: current.topKg };
      break;
    }
    case 'add_set': {
      const from = current.sets ?? 3;
      plan = { remedy: 'add_set', sets: args.sets ?? from + 1, fromSets: from };
      break;
    }
    case 'rep_range': {
      const fromMin = house?.remedy === 'rep_range' ? house.fromMin : last.reps;
      const fromMax = house?.remedy === 'rep_range' ? house.fromMax : last.reps;
      if (args.repsMin == null || args.repsMax == null) {
        if (house?.remedy !== 'rep_range') return { ok: false, error: 'rep_range needs reps_min and reps_max' };
        plan = house;
      } else plan = { remedy: 'rep_range', min: args.repsMin, max: args.repsMax, fromMin, fromMax };
      break;
    }
    case 'swap':
      if (args.substitute && !substitute) return { ok: false, error: `No exercise matches "${args.substitute}"; check with search_exercises` };
      plan = { remedy: 'swap', substituteKey: substitute?.key ?? null, substituteName: substitute?.name ?? null };
      break;
    case 'deload':
      plan = { remedy: 'deload', scale: 0.6 };
      break;
  }
  return { ok: true, plan, assessment: assessProposal(plan, finding, current, unit) };
}

/** Tool reply after a proposal is queued (or refused). */
export function shapeProposalResult(lift: LiftHistory, plan: RemedyPlan, a: Assessment, unit: Unit) {
  const house = a.house ? { summary: a.house.sentence, evidence: `${a.house.evidence.grade}: ${a.house.evidence.source}` } : null;
  if (a.verdict === 'unsafe') {
    return {
      queued: false,
      exercise: lift.name,
      verdict: a.verdict,
      problems: a.problems,
      incline_fix: house,
      note: 'Outside the safety bounds, so it was not sent. The user can still make any change by hand.',
    };
  }
  return {
    queued: true,
    exercise: lift.name,
    change: planText(plan, unit),
    verdict: a.verdict,
    incline_fix: house,
    note:
      a.verdict === 'matches'
        ? "Matches Incline's own fix. The user sees it on their phone and applies it there."
        : "Differs from Incline's fix; the user sees both side by side and picks. Nothing changes until they apply it.",
  };
}

/**
 * get_changelog (MCP and Ask): the same `changelog()` the app screen and web
 * show, cut to the last `days`. No user data.
 */
export function shapeChangelog(days: number, now: number, pack: readonly WhatsNewItem[] = WHATS_NEW) {
  const since = new Date(now - days * 86_400_000).toISOString().slice(0, 10);
  const groups = changelog(pack).filter((d) => d.date >= since);
  return {
    days,
    since,
    updates: groups.map((d) => ({
      date: d.date,
      items: d.items.map((i) => ({
        title: i.title,
        summary: i.body,
        kind: kindOf(i),
        level: levelOf(i),
        ...(i.bullets?.length ? { details: i.bullets } : {}),
        ...(i.native ? { needs_new_build: true } : {}),
      })),
    })),
    ...(groups.length === 0 ? { note: `Nothing new in the last ${days} days.` } : {}),
  };
}

/**
 * Identity and visibility part of get_profile (PROFILE.md §6), so Claude and
 * Ask can answer "who can see my workouts?" the same way the app does.
 * `row` is the stored profile (Postgres or SQLite column names).
 */
export function shapeProfileIdentity(row: {
  handle?: unknown;
  bio?: unknown;
  account_visibility?: unknown;
  visibility?: unknown;
} | null): {
  username: string | null;
  bio: string | null;
  visibility: { account: AccountVisibility; sections: Record<string, Audience>; summary: string };
} {
  const account = isAccountVisibility(row?.account_visibility) ? row.account_visibility : DEFAULT_ACCOUNT_VISIBILITY;
  const bio = typeof row?.bio === 'string' && row.bio.trim() ? row.bio.trim() : null;
  return {
    username: typeof row?.handle === 'string' && row.handle ? `@${row.handle}` : null,
    bio,
    visibility: describeVisibility(account, resolveVisibility(row?.visibility)),
  };
}
