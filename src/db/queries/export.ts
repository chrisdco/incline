import { isMealType, readMealItems } from '@/contracts/nutrition/meals';
import { cacheDirectory, writeAsStringAsync } from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

import { openDatabase } from '../client';
import { isSetType } from '../types';
import { labelledToCanonical } from '@/lib/units';
import { NO_FRIENDS, type ExportFriends } from '@/contracts/export/parts';
import {
  buildExportJson,
  csvForSingleSection,
  applyExportSelection,
  countExportItems,
  isExportPayloadEmpty,
  selectedExportSections,
  rangeStartMs,
  stampFilename,
  DEFAULT_EXPORT_SELECTION,
  type ExportPayload,
  type ExportPlan,
  type ExportRange,
  type ExportRoutine,
  type ExportSelection,
  type ExportSetRow,
  type ExportWorkoutJson,
} from '@/lib/export-data';

interface SetJoinRow {
  workout_id: number;
  workout_uuid: string | null;
  workout_name: string;
  started_at: number;
  ended_at: number | null;
  duration_seconds: number;
  total_volume: number;
  notes: string;
  exercise_id: number;
  exercise_name: string;
  exercise_external_id: string | null;
  set_index: number;
  weight: number;
  reps: number;
  completed: number;
  rest_seconds: number | null;
  set_type: string | null;
  rpe: number | null;
}

async function loadExportSetRows(range: ExportRange): Promise<ExportSetRow[]> {
  const db = await openDatabase();
  const since = rangeStartMs(range);
  const rows = since == null
    ? await db.getAllAsync<SetJoinRow>(
        `SELECT
           w.id as workout_id, w.uuid as workout_uuid, w.name as workout_name,
           w.started_at, w.ended_at, w.duration_seconds, w.total_volume, w.notes,
           s.exercise_id, e.name as exercise_name, e.external_id as exercise_external_id,
           s.set_index, s.weight, s.reps, s.completed, s.rest_seconds, s.set_type, s.rpe
         FROM set_entries s
         JOIN workout_logs w ON w.id = s.workout_log_id
         JOIN exercises e ON e.id = s.exercise_id
         WHERE w.ended_at IS NOT NULL AND w.deleted_at IS NULL AND s.deleted_at IS NULL
         ORDER BY w.started_at ASC, s.exercise_id ASC, s.set_index ASC`,
      )
    : await db.getAllAsync<SetJoinRow>(
        `SELECT
           w.id as workout_id, w.uuid as workout_uuid, w.name as workout_name,
           w.started_at, w.ended_at, w.duration_seconds, w.total_volume, w.notes,
           s.exercise_id, e.name as exercise_name, e.external_id as exercise_external_id,
           s.set_index, s.weight, s.reps, s.completed, s.rest_seconds, s.set_type, s.rpe
         FROM set_entries s
         JOIN workout_logs w ON w.id = s.workout_log_id
         JOIN exercises e ON e.id = s.exercise_id
         WHERE w.ended_at IS NOT NULL AND w.deleted_at IS NULL AND s.deleted_at IS NULL
           AND w.started_at >= ?
         ORDER BY w.started_at ASC, s.exercise_id ASC, s.set_index ASC`,
        since,
      );

  return rows.map((r) => ({
    workoutId: r.workout_id,
    workoutUuid: r.workout_uuid,
    workoutName: r.workout_name,
    startedAt: r.started_at,
    endedAt: r.ended_at,
    durationSeconds: r.duration_seconds,
    totalVolume: r.total_volume,
    notes: r.notes ?? '',
    exerciseId: r.exercise_id,
    exerciseName: r.exercise_name,
    exerciseExternalId: r.exercise_external_id,
    setIndex: r.set_index,
    weight: r.weight,
    reps: r.reps,
    completed: r.completed === 1,
    restSeconds: r.rest_seconds,
    setType: isSetType(r.set_type) ? r.set_type : 'working',
    rpe: typeof r.rpe === 'number' && r.rpe >= 1 && r.rpe <= 10 ? Math.round(r.rpe) : null,
  }));
}

function groupWorkouts(rows: ExportSetRow[]): ExportWorkoutJson[] {
  const map = new Map<number, ExportWorkoutJson>();
  for (const r of rows) {
    let w = map.get(r.workoutId);
    if (!w) {
      w = {
        id: r.workoutId,
        uuid: r.workoutUuid,
        name: r.workoutName,
        startedAt: r.startedAt,
        endedAt: r.endedAt,
        durationSeconds: r.durationSeconds,
        totalVolume: r.totalVolume,
        notes: r.notes,
        sets: [],
      };
      map.set(r.workoutId, w);
    }
    w.sets.push({
      exerciseId: r.exerciseId,
      exerciseName: r.exerciseName,
      exerciseExternalId: r.exerciseExternalId,
      setIndex: r.setIndex,
      weight: r.weight,
      reps: r.reps,
      completed: r.completed,
      restSeconds: r.restSeconds,
      setType: r.setType,
      rpe: r.rpe,
    });
  }
  return [...map.values()];
}

async function loadTimedRows<T extends { recorded_at: number }>(
  sqlAll: string,
  sqlSince: string,
  range: ExportRange,
): Promise<T[]> {
  const db = await openDatabase();
  const since = rangeStartMs(range);
  if (since == null) return db.getAllAsync<T>(sqlAll);
  return db.getAllAsync<T>(sqlSince, since);
}

function groupRows<T>(rows: T[], keyOf: (row: T) => number): Map<number, T[]> {
  const map = new Map<number, T[]>();
  for (const row of rows) {
    const list = map.get(keyOf(row));
    if (list) list.push(row);
    else map.set(keyOf(row), [row]);
  }
  return map;
}

/** Routines and plans of your own; built-in ones are in the app for everyone. No date range: they have no day. */
export async function loadExportRoutines(): Promise<{ routines: ExportRoutine[]; plans: ExportPlan[] }> {
  const db = await openDatabase();
  const routines = await db.getAllAsync<{ id: number; uuid: string | null; name: string; description: string }>(
    'SELECT id, uuid, name, description FROM workout_templates WHERE is_custom = 1 AND deleted_at IS NULL ORDER BY name, id',
  );
  const exercises = await db.getAllAsync<{
    template_id: number; name: string; external_id: string | null; warmup_sets: number; target_sets: number;
    target_reps_min: number; target_reps_max: number; rest_seconds: number; superset_group: number | null; notes: string;
  }>(
    `SELECT te.template_id, e.name, e.external_id, te.warmup_sets, te.target_sets, te.target_reps_min,
            te.target_reps_max, te.rest_seconds, te.superset_group, te.notes
     FROM template_exercises te
     JOIN workout_templates t ON t.id = te.template_id AND t.is_custom = 1 AND t.deleted_at IS NULL
     JOIN exercises e ON e.id = te.exercise_id
     WHERE te.deleted_at IS NULL ORDER BY te.template_id, te.sort_order`,
  );
  const plans = await db.getAllAsync<{ id: number; uuid: string | null; name: string; description: string; weeks: number }>(
    'SELECT id, uuid, name, description, weeks FROM programs WHERE is_custom = 1 AND deleted_at IS NULL ORDER BY name, id',
  );
  const days = await db.getAllAsync<{ program_id: number; week: number; day: number; routine: string }>(
    `SELECT pw.program_id, pw.week, pw.day, t.name AS routine
     FROM program_workouts pw
     JOIN programs p ON p.id = pw.program_id AND p.is_custom = 1 AND p.deleted_at IS NULL
     JOIN workout_templates t ON t.id = pw.template_id
     WHERE pw.deleted_at IS NULL ORDER BY pw.program_id, pw.week, pw.day, pw.sort_order`,
  );
  const exercisesOf = groupRows(exercises, (e) => e.template_id);
  const daysOf = groupRows(days, (d) => d.program_id);
  return {
    routines: routines.map((r) => ({
      uuid: r.uuid,
      name: r.name,
      description: r.description,
      exercises: (exercisesOf.get(r.id) ?? []).map((e) => ({
        exerciseName: e.name,
        exerciseExternalId: e.external_id,
        warmupSets: e.warmup_sets,
        sets: e.target_sets,
        repsMin: e.target_reps_min,
        repsMax: e.target_reps_max,
        restSeconds: e.rest_seconds,
        supersetGroup: e.superset_group,
        notes: e.notes,
      })),
    })),
    plans: plans.map((p) => ({
      uuid: p.uuid,
      name: p.name,
      description: p.description,
      weeks: p.weeks,
      days: (daysOf.get(p.id) ?? []).map(({ week, day, routine }) => ({ week, day, routine })),
    })),
  };
}

async function buildJsonPayload(range: ExportRange, rows: ExportSetRow[], friends: ExportFriends): Promise<ExportPayload> {
  const db = await openDatabase();
  const profile = await db.getFirstAsync<{ name: string; unit: string; goal: string | null }>(
    'SELECT name, unit, goal FROM user_profile WHERE id = 1',
  );
  const customExercises = await db.getAllAsync<{
    id: number;
    uuid: string | null;
    name: string;
    primary_muscle: string;
    equipment: string;
    external_id: string | null;
  }>(
    `SELECT id, uuid, name, primary_muscle, equipment, external_id
     FROM exercises WHERE is_custom = 1 AND deleted_at IS NULL ORDER BY name`,
  );
  const bodyweight = await loadTimedRows<{
    id: number;
    weight: number;
    unit: string;
    recorded_at: number;
  }>(
    'SELECT id, weight, unit, recorded_at FROM bodyweight_entries WHERE deleted_at IS NULL ORDER BY recorded_at ASC',
    'SELECT id, weight, unit, recorded_at FROM bodyweight_entries WHERE deleted_at IS NULL AND recorded_at >= ? ORDER BY recorded_at ASC',
    range,
  );
  const bodyMeasurements = await loadTimedRows<{
    id: number;
    metric: string;
    value: number;
    unit: string;
    recorded_at: number;
  }>(
    'SELECT id, metric, value, unit, recorded_at FROM body_measurements WHERE deleted_at IS NULL ORDER BY recorded_at ASC',
    'SELECT id, metric, value, unit, recorded_at FROM body_measurements WHERE deleted_at IS NULL AND recorded_at >= ? ORDER BY recorded_at ASC',
    range,
  );

  const meals = await loadTimedRows<{ uuid: string; meal_type: string; recorded_at: number; items: string }>(
    'SELECT uuid, meal_type, eaten_at AS recorded_at, items FROM meal_logs WHERE deleted_at IS NULL ORDER BY eaten_at ASC',
    'SELECT uuid, meal_type, eaten_at AS recorded_at, items FROM meal_logs WHERE deleted_at IS NULL AND eaten_at >= ? ORDER BY eaten_at ASC',
    range,
  );

  return {
    exportedAt: new Date().toISOString(),
    version: 1,
    app: 'incline',
    range,
    profile: profile
      ? { name: profile.name, unit: profile.unit, goal: profile.goal }
      : null,
    workouts: groupWorkouts(rows),
    ...(await loadExportRoutines()),
    friends,
    customExercises: customExercises.map((e) => ({
      id: e.id,
      uuid: e.uuid,
      name: e.name,
      primaryMuscle: e.primary_muscle,
      equipment: e.equipment,
      externalId: e.external_id,
    })),
    bodyweight: bodyweight.map((b) => ({
      id: b.id,
      // Canonical kg; older synced rows may still carry 'lb'.
      weight: labelledToCanonical(b.weight, b.unit),
      unit: 'kg',
      recordedAt: b.recorded_at,
    })),
    bodyMeasurements: bodyMeasurements.map((m) => ({
      id: m.id,
      metric: m.metric,
      value: labelledToCanonical(m.value, m.unit),
      unit: 'cm',
      recordedAt: m.recorded_at,
    })),
    meals: meals.map((m) => ({
      uuid: m.uuid,
      mealType: isMealType(m.meal_type) ? m.meal_type : 'snack',
      eatenAt: m.recorded_at,
      items: readMealItems(m.items),
    })),
  };
}

async function writeAndShare(contents: string, filename: string, mimeType: string): Promise<void> {
  const dir = cacheDirectory;
  if (!dir) throw new Error('No cache directory available');
  const uri = `${dir}${filename}`;
  await writeAsStringAsync(uri, contents, { encoding: 'utf8' });
  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) throw new Error('Sharing is not available on this device');
  await Sharing.shareAsync(uri, {
    mimeType,
    dialogTitle: 'Export workout data',
    UTI: mimeType === 'text/csv' ? 'public.comma-separated-values-text' : 'public.json',
  });
}

export interface ExportShareResult {
  shared: boolean;
  format: 'csv' | 'json';
  itemCount: number;
  usedJsonFallback?: boolean;
}

async function loadSelectedPayload(
  range: ExportRange,
  selection: ExportSelection,
  friends: ExportFriends,
): Promise<{ payload: ExportPayload; setRows: ExportSetRow[] }> {
  const setRows = selection.workouts ? await loadExportSetRows(range) : [];
  const raw = await buildJsonPayload(range, setRows, friends);
  return { payload: applyExportSelection(raw, selection), setRows };
}

/** CSV for a single selected table, or JSON when several types are on. */
export async function shareSelectedExport(
  format: 'csv' | 'json',
  range: ExportRange = 'all',
  selection: ExportSelection = DEFAULT_EXPORT_SELECTION,
  /** Friends live on the server: the screen fetches them, and says so when it can't. */
  friends: ExportFriends = NO_FRIENDS,
): Promise<ExportShareResult> {
  const sections = selectedExportSections(selection);
  if (sections.length === 0) return { shared: false, format, itemCount: 0 };

  const { payload, setRows } = await loadSelectedPayload(range, selection, friends);
  if (isExportPayloadEmpty(payload)) return { shared: false, format, itemCount: 0 };

  const itemCount = countExportItems(payload);

  if (format === 'csv' && sections.length === 1) {
    const csv = csvForSingleSection(sections[0], payload, setRows);
    if (!csv) return { shared: false, format, itemCount: 0 };
    await writeAndShare(csv.contents, stampFilename(csv.filenamePrefix, 'csv'), 'text/csv');
    return { shared: true, format: 'csv', itemCount };
  }

  const json = buildExportJson(payload);
  await writeAndShare(json, stampFilename('incline-backup', 'json'), 'application/json');
  return {
    shared: true,
    format: 'json',
    itemCount,
    usedJsonFallback: format === 'csv',
  };
}
