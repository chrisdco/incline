/**
 * What the Today widget needs beyond the plan slot: a routine's lifts with
 * their targets, and the workout finished today next to the same one last time.
 * Batched, a fixed number of queries.
 */
import { lightSets } from '@/contracts/plans/plan-adapt';
import { resolveWeightUnit } from '@/lib/units';
import { ghostWorkingSql } from '@/lib/session-ghost';
import { exerciseRefKeyFromRow } from '@/sync/exercise-ref';

import { openDatabase } from '../client';
import type { Unit } from '../types';
import type { StepPrefs } from '@/contracts/coaching/load-step';
import { getTemplateSuggestions } from './coaching/suggestions';
import { isLightPlanStart } from './programs';
import { getTemplate } from './templates';

type UnitOverrides = Readonly<Record<string, Unit>>;

export interface WidgetRoutine {
  id: number;
  name: string;
  minutes: number;
  lifts: { name: string; sets: number; weightKg: number; reps: number; unit: Unit }[];
}

/** A routine's lifts with the same targets the routine screen suggests. */
export async function getWidgetRoutine(
  templateId: number,
  unit: Unit,
  overrides: UnitOverrides,
  now = Date.now(),
  steps?: StepPrefs,
): Promise<WidgetRoutine | null> {
  const [template, suggestions, light] = await Promise.all([
    getTemplate(templateId),
    getTemplateSuggestions(templateId, unit, overrides, { steps }),
    isLightPlanStart(templateId, now).catch(() => false),
  ]);
  if (!template) return null;
  const target = new Map(suggestions.map((s) => [s.exerciseId, s]));
  return {
    id: template.id,
    name: template.name,
    minutes: Math.max(0, template.estimatedMinutes ?? 0),
    lifts: (template.exercises ?? []).map((te) => {
      const s = target.get(te.exerciseId);
      return {
        name: te.exercise?.name ?? 'Exercise',
        sets: light ? lightSets(te.targetSets) : te.targetSets,
        weightKg: s?.weight ?? 0,
        reps: s?.reps ?? te.targetRepsMin,
        unit: resolveWeightUnit(overrides, te.exercise?.refKey, unit),
      };
    }),
  };
}

export interface WidgetDoneWorkout {
  id: number;
  name: string;
  durationSec: number;
  lifts: {
    exerciseId: number;
    /** Cross-device exercise key: resolves the per-exercise unit. */
    refKey: string | null;
    name: string;
    sets: number;
    topKg: number;
    /** Heaviest working set of this lift the last time this routine was done; 0 = no earlier one. */
    prevTopKg: number;
    /** Reps at `topKg`. */
    reps: number;
  }[];
}

/** Any finished workout, ever: tells a first day from a day off. */
export async function hasFinishedWorkout(): Promise<boolean> {
  const db = await openDatabase();
  return !!(await db.getFirstAsync<{ id: number }>('SELECT id FROM workout_logs WHERE ended_at IS NOT NULL AND deleted_at IS NULL LIMIT 1'));
}

/** The last workout finished today, against the previous time the same routine was done. */
export async function getWidgetDoneToday(now = Date.now()): Promise<WidgetDoneWorkout | null> {
  const db = await openDatabase();
  const d = new Date(now);
  const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const log = await db.getFirstAsync<{
    id: number;
    name: string;
    template_id: number | null;
    started_at: number;
    ended_at: number;
    duration_seconds: number;
  }>(
    `SELECT id, name, template_id, started_at, ended_at, duration_seconds FROM workout_logs
     WHERE ended_at IS NOT NULL AND deleted_at IS NULL AND started_at >= ? AND started_at <= ?
     ORDER BY started_at DESC LIMIT 1`,
    dayStart,
    now,
  );
  if (!log) return null;
  const prev =
    log.template_id != null
      ? await db.getFirstAsync<{ id: number }>(
          `SELECT id FROM workout_logs
           WHERE template_id = ? AND ended_at IS NOT NULL AND deleted_at IS NULL AND started_at < ?
           ORDER BY started_at DESC LIMIT 1`,
          log.template_id,
          log.started_at,
        )
      : null;
  const rows = await db.getAllAsync<{ workout_log_id: number; exercise_id: number; name: string; weight: number; reps: number; loaded: number; is_custom: number; uuid: string | null; external_id: string | null }>(
    `SELECT s.workout_log_id, s.exercise_id, e.name, e.is_custom, e.uuid, e.external_id, s.weight, s.reps,
       CASE WHEN ${ghostWorkingSql('s')} THEN 1 ELSE 0 END AS loaded
     FROM set_entries s JOIN exercises e ON e.id = s.exercise_id
     WHERE s.workout_log_id IN (?, ?) AND s.deleted_at IS NULL AND s.completed = 1
       AND (s.set_type IS NULL OR s.set_type <> 'warmup')
     ORDER BY s.id`,
    log.id,
    prev?.id ?? log.id,
  );
  const prevTop = new Map<number, number>();
  const lifts = new Map<number, WidgetDoneWorkout['lifts'][number]>();
  for (const r of rows) {
    if (r.workout_log_id !== log.id) {
      if (r.loaded) prevTop.set(r.exercise_id, Math.max(prevTop.get(r.exercise_id) ?? 0, r.weight));
      continue;
    }
    const l = lifts.get(r.exercise_id) ?? { exerciseId: r.exercise_id, refKey: exerciseRefKeyFromRow(r.exercise_id, r), name: r.name, sets: 0, topKg: 0, prevTopKg: 0, reps: 0 };
    l.sets += 1;
    if (r.loaded ? r.weight > l.topKg || (r.weight === l.topKg && r.reps > l.reps) : l.topKg === 0 && r.reps > l.reps) {
      l.topKg = r.loaded ? r.weight : 0;
      l.reps = r.reps;
    }
    lifts.set(r.exercise_id, l);
  }
  return {
    id: log.id,
    name: log.name,
    // Stored duration excludes pauses; fall back to wall time for old rows.
    durationSec: log.duration_seconds > 0 ? log.duration_seconds : Math.max(0, (log.ended_at - log.started_at) / 1000),
    lifts: [...lifts.values()].map((l) => ({ ...l, prevTopKg: prevTop.get(l.exerciseId) ?? 0 })),
  };
}
