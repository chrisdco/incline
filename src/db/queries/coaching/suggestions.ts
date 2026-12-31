import { effectiveRpe } from '@/contracts/coaching/rep-quality';
import { usualRepRange, type RepRange } from '@/contracts/coaching/set-targets';
import { loadSteps, stepPrefs, type StepPrefs } from '@/contracts/coaching/load-step';
import { TRAINING } from '@/contracts/coaching/training-rules';
import { openDatabase } from '../../client';
import { getLastSetsForExercises, getRecentTopSetsForExercises, listExercises, getExercise } from '../exercises';
import { getTemplate } from '../templates';
import { getResetOverrides } from '../progression';
import { getCoachLoads, type CoachLoad } from '../coach-loads';
import { suggestNextLoad } from '@/coaching/overload';
import { describeTargets } from '@/coaching/targets-text';
import { exerciseRefKeyFromRow } from '@/sync/exercise-ref';
import { gymIncrement } from '@/coaching/plates';
import { getGymByUuid, readCurrentGymUuid } from '../gyms';
import { explainSuggestion, REASON_HISTORY_SESSIONS } from '@/coaching/reason';
import { getTodayReadiness } from '@/coaching/readiness-store';
import { collectStalledLifts, STALLED_RECENT_DAYS, type StalledLift } from '@/coaching/stalled';
import { rankSubstitutes } from '@/coaching/substitution';
import type { ReadinessLevel, TrainingSuggestion } from '@/coaching/types';
import type { Exercise, SetEntry, Unit } from '../../types';
import { resolveWeightUnit } from '@/lib/units';

/** An applied plateau reset caps this session's loads (PROGRESSION.md §3); reps stay the rule's. */
function applyResetOverride(s: TrainingSuggestion, resetKg: number | undefined, unit: Unit): void {
  if (resetKg == null || !(resetKg > 0) || s.sets.length === 0) return;
  s.sets = s.sets.map((t) => ({ weight: Math.min(t.weight, resetKg), reps: t.reps }));
  s.weight = resetKg;
  s.reasonCode = 'plateau_reset';
  s.reasonText = `Plateau reset. Lighter this session, then build back up: ${describeTargets(s.sets, unit)}.`;
}

/**
 * A coach's weight counts for the first workout after it was applied, and is
 * never heavier than a day that starts lighter (their choice, a break, or a reset they took).
 */
export function withCoachLoad(s: TrainingSuggestion, load: CoachLoad | undefined, range: RepRange, unit: Unit, lastAt: number | null, now: number): TrainingSuggestion {
  if (!load || load.at > now || (lastAt !== null && lastAt > load.at)) return s;
  const lighter = s.reasonCode === 'readiness_hold' || s.reasonCode === 'comeback' || s.reasonCode === 'plateau_reset';
  if (lighter && s.weight > 0 && s.weight <= load.kg) return s;
  // More than Incline would ask: start at the bottom of the range.
  const reps = (i: number) => (load.kg > s.weight ? range.min : (s.sets[i] ?? s).reps);
  const sets = Array.from({ length: s.targetSets }, (_, i) => ({ weight: load.kg, reps: reps(i) }));
  return {
    ...s,
    weight: load.kg,
    reps: sets[0]?.reps ?? range.min,
    sets,
    reasonCode: 'coach_weight',
    reasonText: `${load.from} set this weight for one workout: ${describeTargets(sets, unit)}.`,
    coach: { from: load.from, suggestion: load.suggestion, ref: load.ref, instead: s },
  };
}

/** Every working set ticked, with or without a weight. */
function tickedCount(sets: SetEntry[]): number {
  return sets.filter((s) => s.completed && (s.setType ?? 'working') === 'working').length;
}

function workingSets(sets: SetEntry[]): { weight: number; reps: number; rpe: number | null; dirty: boolean }[] {
  return sets
    .filter((s) => s.completed && s.weight > 0 && (s.setType ?? 'working') === 'working')
    // A dirty-reps set was at the limit: hold the load as if RPE 10 (WORKOUT-SETS.md).
    .map((s) => ({ weight: s.weight, reps: s.reps, rpe: effectiveRpe(s.rpe, s.repQuality), dirty: s.repQuality === 'dirty' }));
}

/** One lift to suggest for; no `range` = the reps this person usually does. */
interface SuggestionTarget {
  exerciseId: number;
  name: string;
  refKey: string | null | undefined;
  range: RepRange | null;
  /** Null = as many sets as last time. */
  sets: number | null;
}

interface SuggestionOptions {
  /** The workout's gym tag (null = none); omitted = the current gym. */
  gymUuid?: string | null;
  /** The moment to suggest for: an open workout's start, so its targets don't move while it is open. */
  now?: number;
  /** Own weight steps and what a dumbbell weight means, from settings. */
  steps?: StepPrefs;
  /** Suggest as if this were today's choice; omitted = what they chose. */
  readiness?: ReadinessLevel | null;
}

/** Suggestions for these lifts: batched reads, then the shared rules. */
async function buildSuggestions(
  targets: readonly SuggestionTarget[],
  unit: Unit,
  unitOverrides: Readonly<Record<string, Unit>>,
  opts: SuggestionOptions,
): Promise<TrainingSuggestion[]> {
  if (targets.length === 0) return [];
  const ids = targets.map((t) => t.exerciseId);
  // The day the workout started: "Tired" still counts past midnight.
  const now = opts.now ?? Date.now();
  const [lastMap, historyMap, readiness, gym, resets, coachLoads] = await Promise.all([
    getLastSetsForExercises(ids),
    getRecentTopSetsForExercises(ids, REASON_HISTORY_SESSIONS),
    opts.readiness === undefined ? getTodayReadiness(now) : opts.readiness,
    resolveGym(opts.gymUuid),
    getResetOverrides(ids),
    getCoachLoads(ids),
  ]);
  const out: TrainingSuggestion[] = [];
  for (const t of targets) {
    const last = workingSets(lastMap[t.exerciseId] ?? []);
    const lastTicked = tickedCount(lastMap[t.exerciseId] ?? []);
    const history = historyMap[t.exerciseId] ?? [];
    const range = t.range ?? usualRepRange(history.slice(0, TRAINING.usualRangeSessions).map((h) => h.reps));
    // Nothing planned and nothing logged: there is nothing to say yet.
    if (!range) continue;
    const exUnit = resolveWeightUnit(unitOverrides, t.refKey, unit);
    const increment = loadSteps({
      own: t.refKey ? opts.steps?.exerciseWeightSteps?.[t.refKey] : null,
      gym: gymIncrement(gym, exUnit),
    });
    let suggestion = suggestNextLoad({
      exerciseId: t.exerciseId,
      exerciseName: t.name,
      lastWorkingSets: last,
      lastTicked,
      before: history.slice(1),
      targetRepsMin: range.min,
      targetRepsMax: range.max,
      targetSets: t.sets ?? Math.max(1, last.length),
      unit: exUnit,
      readiness,
      increment,
      lastAt: history[0]?.startedAt ?? null,
      now,
    });
    suggestion.steps = increment;
    applyResetOverride(suggestion, resets.get(t.exerciseId), exUnit);
    // Numbers above are final; the reason only explains them.
    const context: Parameters<typeof explainSuggestion>[1] = {
      lastSets: last,
      lastTicked,
      history,
      targetRepsMin: range.min,
      targetRepsMax: range.max,
      rangeSource: t.range ? 'routine' : 'usual',
      unit: exUnit,
      unitSource: exUnit === unit ? 'global' : 'exercise',
      readiness,
      now,
      increment,
    };
    suggestion.reason = explainSuggestion(suggestion, context);
    const coached = withCoachLoad(suggestion, coachLoads.get(t.exerciseId), range, exUnit, history[0]?.startedAt ?? null, now);
    if (coached !== suggestion) suggestion = { ...coached, reason: explainSuggestion(coached, context) };
    out.push(suggestion);
  }
  return out;
}

async function routineTargets(templateId: number): Promise<SuggestionTarget[]> {
  const template = await getTemplate(templateId);
  return (template?.exercises ?? []).map((te) => ({
    exerciseId: te.exerciseId,
    name: te.exercise?.name ?? 'Exercise',
    refKey: te.exercise?.refKey,
    range: { min: te.targetRepsMin, max: te.targetRepsMax },
    sets: te.targetSets,
  }));
}

/**
 * Suggestions for every exercise in a routine. `unit` is the global display
 * unit; `unitOverrides` (settings `exerciseWeightUnits`) lets an exercise
 * progress in its own unit's plates. The gym's plates set the load step (#243).
 */
export async function getTemplateSuggestions(
  templateId: number,
  unit: Unit,
  unitOverrides: Readonly<Record<string, Unit>> = {},
  opts: SuggestionOptions = {},
): Promise<TrainingSuggestion[]> {
  return buildSuggestions(await routineTargets(templateId), unit, unitOverrides, opts);
}

/**
 * The sets a workout starts with when they chose to go lighter today, per
 * exercise; null on any other day. The same numbers Home showed for it.
 */
export async function getLighterStart(templateId: number, now = Date.now()): Promise<Map<number, TrainingSuggestion['sets']> | null> {
  if ((await getTodayReadiness(now)) !== 'tired') return null;
  const { useSettings } = await import('@/store/settings-store');
  const s = useSettings.getState();
  const list = await getTemplateSuggestions(templateId, s.unit, s.exerciseWeightUnits, { steps: stepPrefs(s), now, readiness: 'tired' });
  return new Map(list.map((x) => [x.exerciseId, x.sets]));
}

/** One lift that gets a smaller weight by going lighter today. Weights in kg. */
export interface LighterLift {
  exerciseId: number;
  name: string;
  from: number;
  to: number;
  unit: Unit;
}

/**
 * What "Go lighter" does to a routine: today's weights beside the usual ones,
 * from the same rules the workout uses. Lifts it leaves alone (no weight yet,
 * or already coming back lighter) are not in it.
 */
export async function getLighterLifts(
  templateId: number,
  unit: Unit,
  unitOverrides: Readonly<Record<string, Unit>> = {},
  opts: Omit<SuggestionOptions, 'readiness'> = {},
): Promise<LighterLift[]> {
  const targets = await routineTargets(templateId);
  const [usual, lighter] = await Promise.all([
    buildSuggestions(targets, unit, unitOverrides, { ...opts, readiness: null }),
    buildSuggestions(targets, unit, unitOverrides, { ...opts, readiness: 'tired' }),
  ]);
  const to = new Map(lighter.map((s) => [s.exerciseId, s.weight]));
  const refs = new Map(targets.map((t) => [t.exerciseId, t.refKey]));
  const seen = new Set<number>();
  return usual.flatMap((s) => {
    const next = to.get(s.exerciseId) ?? s.weight;
    if (seen.has(s.exerciseId) || !(next > 0 && next < s.weight)) return [];
    seen.add(s.exerciseId);
    return { exerciseId: s.exerciseId, name: s.exerciseName, from: s.weight, to: next, unit: resolveWeightUnit(unitOverrides, refs.get(s.exerciseId), unit) };
  });
}

/**
 * Suggestions for the lifts of a live workout: the routine's rep range where
 * it has one, else the person's usual reps. So an exercise added on the day,
 * or a workout with no routine, is suggested for just the same.
 */
export async function getSessionSuggestions(
  exerciseIds: number[],
  templateId: number | null,
  unit: Unit,
  unitOverrides: Readonly<Record<string, Unit>> = {},
  opts: SuggestionOptions = {},
): Promise<TrainingSuggestion[]> {
  const ids = [...new Set(exerciseIds.filter((id) => id > 0))];
  if (ids.length === 0) return [];
  const routine = new Map((templateId ? await routineTargets(templateId) : []).map((t) => [t.exerciseId, t]));
  const extra = ids.filter((id) => !routine.has(id));
  const named = new Map<number, SuggestionTarget>();
  if (extra.length > 0) {
    const db = await openDatabase();
    const rows = await db.getAllAsync<{ id: number; name: string; is_custom: number; uuid: string | null; external_id: string | null }>(
      `SELECT id, name, is_custom, uuid, external_id FROM exercises WHERE id IN (${extra.map(() => '?').join(',')})`,
      ...extra,
    );
    for (const r of rows) {
      named.set(r.id, { exerciseId: r.id, name: r.name, refKey: exerciseRefKeyFromRow(r.id, r), range: null, sets: null });
    }
  }
  const targets = ids.flatMap((id) => routine.get(id) ?? named.get(id) ?? []);
  return buildSuggestions(targets, unit, unitOverrides, opts);
}

/** The gym whose plates drive increments: explicit tag, or the current gym when omitted. */
export async function resolveGym(gymUuid: string | null | undefined) {
  if (gymUuid === null) return null;
  const uuid = gymUuid ?? (await readCurrentGymUuid(await openDatabase()));
  return uuid ? getGymByUuid(uuid) : null;
}

/** Days since each primary muscle was last trained (exposure, not medical recovery). */
export async function getMuscleExposureDays(now = Date.now()): Promise<Record<string, number>> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<{ primary_muscle: string; last_at: number }>(
    `SELECT e.primary_muscle, MAX(w.started_at) as last_at
     FROM set_entries s
     JOIN workout_logs w ON w.id = s.workout_log_id
     JOIN exercises e ON e.id = s.exercise_id
     WHERE w.ended_at IS NOT NULL AND w.deleted_at IS NULL
       AND s.deleted_at IS NULL AND s.completed = 1
       AND (s.set_type IS NULL OR s.set_type = 'working')
     GROUP BY e.primary_muscle`,
  );
  const out: Record<string, number> = {};
  for (const r of rows) {
    out[r.primary_muscle] = Math.floor((now - r.last_at) / 86_400_000);
  }
  return out;
}

/**
 * Lifts with a plateau signal for Progress. Two queries total: candidate
 * exercises (trained recently, enough sessions for the check), then one
 * batched top-set read for all of them.
 */
export async function getStalledLifts(now = Date.now()): Promise<StalledLift[]> {
  const db = await openDatabase();
  const candidates = await db.getAllAsync<{ id: number; name: string }>(
    `SELECT e.id, e.name
     FROM set_entries s
     JOIN workout_logs w ON w.id = s.workout_log_id
     JOIN exercises e ON e.id = s.exercise_id
     WHERE w.ended_at IS NOT NULL AND w.deleted_at IS NULL
       AND s.deleted_at IS NULL AND s.completed = 1 AND s.weight > 0 AND s.reps > 0
       AND (s.set_type IS NULL OR s.set_type = 'working')
     GROUP BY e.id
     HAVING COUNT(DISTINCT w.id) >= ? AND MAX(w.started_at) >= ?`,
    REASON_HISTORY_SESSIONS,
    now - STALLED_RECENT_DAYS * 86_400_000,
  );
  if (candidates.length === 0) return [];
  const names: Record<number, string> = {};
  for (const c of candidates) names[c.id] = c.name;
  const histories = await getRecentTopSetsForExercises(
    candidates.map((c) => c.id),
    REASON_HISTORY_SESSIONS,
  );
  return collectStalledLifts(histories, names, now);
}

/** Ranked local substitutes by muscle, pattern, and equipment. */
export async function getExerciseSubstitutes(exerciseId: number, limit = 6): Promise<Exercise[]> {
  const source = await getExercise(exerciseId);
  if (!source) return [];
  const all = await listExercises();
  return rankSubstitutes(source, all)
    .slice(0, limit)
    .map((s) => s.exercise);
}
