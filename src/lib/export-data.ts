/**
 * Pure CSV/JSON builders for workout export (#6).
 * DB gathering lives in `src/db/queries/export.ts`.
 */
import { countFriends, NO_FRIENDS, type ExportFriends } from '@/contracts/export/parts';
import type { MealItem, MealType } from '@/contracts/nutrition/meals';
import type { SetType } from '@/db/types';

export type ExportRange = 'all' | '30d' | '90d' | '365d';

export type ExportSectionId = 'workouts' | 'routines' | 'customExercises' | 'bodyweight' | 'bodyMeasurements' | 'meals' | 'friends';

export type ExportSelection = Record<ExportSectionId, boolean>;

export const DEFAULT_EXPORT_SELECTION: ExportSelection = {
  workouts: true,
  routines: true,
  customExercises: true,
  bodyweight: true,
  bodyMeasurements: true,
  meals: true,
  friends: true,
};

export const EXPORT_SECTION_OPTIONS: { id: ExportSectionId; label: string; hint: string }[] = [
  { id: 'workouts', label: 'Workouts & sets', hint: 'Finished sessions, one row per set' },
  { id: 'routines', label: 'Routines & plans', hint: 'The ones you made or changed' },
  { id: 'customExercises', label: 'Custom exercises', hint: 'Your catalog, not the built-in library' },
  { id: 'bodyweight', label: 'Bodyweight', hint: 'Logged scale entries' },
  { id: 'bodyMeasurements', label: 'Circumference', hint: 'Arms, chest, waist, hips, thighs, calves' },
  { id: 'meals', label: 'Meals', hint: 'Each food with calories and macros' },
  { id: 'friends', label: 'Friends', hint: 'Who you follow, who follows you, who you blocked' },
];

export interface ExportSetRow {
  workoutId: number;
  workoutUuid: string | null;
  workoutName: string;
  startedAt: number;
  endedAt: number | null;
  durationSeconds: number;
  totalVolume: number;
  notes: string;
  exerciseId: number;
  exerciseName: string;
  exerciseExternalId: string | null;
  setIndex: number;
  weight: number;
  reps: number;
  completed: boolean;
  restSeconds: number | null;
  setType: SetType;
  rpe: number | null;
}

export interface ExportWorkoutJson {
  id: number;
  uuid: string | null;
  name: string;
  startedAt: number;
  endedAt: number | null;
  durationSeconds: number;
  totalVolume: number;
  notes: string;
  sets: {
    exerciseId: number;
    exerciseName: string;
    exerciseExternalId: string | null;
    setIndex: number;
    weight: number;
    reps: number;
    completed: boolean;
    restSeconds: number | null;
    setType: SetType;
    rpe: number | null;
  }[];
}

export interface ExportRoutine {
  uuid: string | null;
  name: string;
  description: string;
  exercises: {
    exerciseName: string;
    exerciseExternalId: string | null;
    warmupSets: number;
    sets: number;
    repsMin: number;
    repsMax: number;
    restSeconds: number;
    supersetGroup: number | null;
    notes: string;
  }[];
}

export interface ExportPlan {
  uuid: string | null;
  name: string;
  description: string;
  weeks: number;
  days: { week: number; day: number; routine: string }[];
}

export interface ExportPayload {
  exportedAt: string;
  version: 1;
  app: 'incline';
  range: ExportRange;
  selection?: ExportSelection;
  profile: {
    name: string;
    unit: string;
    goal: string | null;
  } | null;
  workouts: ExportWorkoutJson[];
  routines: ExportRoutine[];
  plans: ExportPlan[];
  friends: ExportFriends;
  customExercises: {
    id: number;
    uuid: string | null;
    name: string;
    primaryMuscle: string;
    equipment: string;
    externalId: string | null;
  }[];
  bodyweight: {
    id: number;
    weight: number;
    unit: string;
    recordedAt: number;
  }[];
  bodyMeasurements: {
    id: number;
    metric: string;
    value: number;
    unit: string;
    recordedAt: number;
  }[];
  meals: { uuid: string; mealType: MealType; eatenAt: number; items: MealItem[] }[];
}

export function rangeStartMs(range: ExportRange, now = Date.now()): number | null {
  if (range === 'all') return null;
  const days = range === '30d' ? 30 : range === '90d' ? 90 : 365;
  return now - days * 86_400_000;
}

export function csvEscape(value: string | number | boolean | null | undefined): string {
  if (value == null) return '';
  const s = typeof value === 'boolean' ? (value ? '1' : '0') : String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

const CSV_HEADERS = [
  'workout_id',
  'workout_uuid',
  'workout_name',
  'started_at_iso',
  'ended_at_iso',
  'duration_seconds',
  'total_volume_kg',
  'workout_notes',
  'exercise_id',
  'exercise_name',
  'exercise_external_id',
  'set_index',
  'weight_kg',
  'reps',
  'completed',
  'rest_seconds',
  'set_type',
  'rpe',
] as const;

export function buildSetsCsv(rows: ExportSetRow[]): string {
  const lines = [CSV_HEADERS.join(',')];
  for (const r of rows) {
    lines.push(
      [
        csvEscape(r.workoutId),
        csvEscape(r.workoutUuid),
        csvEscape(r.workoutName),
        csvEscape(new Date(r.startedAt).toISOString()),
        csvEscape(r.endedAt != null ? new Date(r.endedAt).toISOString() : ''),
        csvEscape(r.durationSeconds),
        csvEscape(r.totalVolume),
        csvEscape(r.notes),
        csvEscape(r.exerciseId),
        csvEscape(r.exerciseName),
        csvEscape(r.exerciseExternalId),
        csvEscape(r.setIndex),
        csvEscape(r.weight),
        csvEscape(r.reps),
        csvEscape(r.completed),
        csvEscape(r.restSeconds),
        csvEscape(r.setType),
        csvEscape(r.rpe),
      ].join(','),
    );
  }
  return lines.join('\n');
}

export function buildBodyweightCsv(rows: ExportPayload['bodyweight']): string {
  const lines = ['id,weight,unit,recorded_at_iso'];
  for (const r of rows) {
    lines.push([csvEscape(r.id), csvEscape(r.weight), csvEscape(r.unit), csvEscape(new Date(r.recordedAt).toISOString())].join(','));
  }
  return lines.join('\n');
}

export function buildMeasurementsCsv(rows: ExportPayload['bodyMeasurements']): string {
  const lines = ['id,metric,value,unit,recorded_at_iso'];
  for (const r of rows) {
    lines.push([
      csvEscape(r.id),
      csvEscape(r.metric),
      csvEscape(r.value),
      csvEscape(r.unit),
      csvEscape(new Date(r.recordedAt).toISOString()),
    ].join(','));
  }
  return lines.join('\n');
}

export function buildCustomExercisesCsv(rows: ExportPayload['customExercises']): string {
  const lines = ['id,uuid,name,primary_muscle,equipment,external_id'];
  for (const r of rows) {
    lines.push([
      csvEscape(r.id),
      csvEscape(r.uuid),
      csvEscape(r.name),
      csvEscape(r.primaryMuscle),
      csvEscape(r.equipment),
      csvEscape(r.externalId),
    ].join(','));
  }
  return lines.join('\n');
}

export function selectedExportSections(sel: ExportSelection): ExportSectionId[] {
  return EXPORT_SECTION_OPTIONS.map((o) => o.id).filter((id) => sel[id]);
}

export function applyExportSelection(payload: ExportPayload, sel: ExportSelection): ExportPayload {
  return {
    ...payload,
    selection: sel,
    workouts: sel.workouts ? payload.workouts : [],
    routines: sel.routines ? payload.routines : [],
    plans: sel.routines ? payload.plans : [],
    friends: sel.friends ? payload.friends : NO_FRIENDS,
    customExercises: sel.customExercises ? payload.customExercises : [],
    bodyweight: sel.bodyweight ? payload.bodyweight : [],
    bodyMeasurements: sel.bodyMeasurements ? payload.bodyMeasurements : [],
    meals: sel.meals ? payload.meals : [],
  };
}

export function isExportPayloadEmpty(payload: ExportPayload): boolean {
  return countExportItems(payload) === 0;
}

export function countExportItems(payload: ExportPayload): number {
  return (
    payload.workouts.length
    + payload.routines.length
    + payload.plans.length
    + payload.customExercises.length
    + payload.bodyweight.length
    + payload.bodyMeasurements.length
    + payload.meals.length
    + countFriends(payload.friends)
  );
}

export function buildRoutinesCsv(rows: ExportRoutine[]): string {
  const lines = ['routine,exercise,warmup_sets,sets,reps_min,reps_max,rest_seconds,superset,notes'];
  for (const r of rows) {
    for (const e of r.exercises) {
      lines.push([r.name, e.exerciseName, e.warmupSets, e.sets, e.repsMin, e.repsMax, e.restSeconds, e.supersetGroup, e.notes].map(csvEscape).join(','));
    }
  }
  return lines.join('\n');
}

export function buildMealsCsv(rows: ExportPayload['meals']): string {
  const lines = ['meal_id,meal_type,eaten_at_iso,food,amount,kcal,protein_g,carbs_g,fat_g'];
  for (const m of rows) {
    for (const i of m.items) {
      lines.push([m.uuid, m.mealType, new Date(m.eatenAt).toISOString(), i.name, i.amount, i.kcal, i.protein_g, i.carbs_g, i.fat_g].map(csvEscape).join(','));
    }
  }
  return lines.join('\n');
}

export function buildFriendsCsv(friends: ExportFriends): string {
  const lines = ['list,username,name'];
  for (const [list, people] of Object.entries(friends)) {
    for (const p of people) lines.push([list, p.username, p.name].map(csvEscape).join(','));
  }
  return lines.join('\n');
}

export function csvForSingleSection(
  section: ExportSectionId,
  payload: ExportPayload,
  setRows: ExportSetRow[],
): { contents: string; filenamePrefix: string } | null {
  if (section === 'workouts') {
    if (setRows.length === 0) return null;
    return { contents: buildSetsCsv(setRows), filenamePrefix: 'incline-workouts' };
  }
  if (section === 'bodyweight') {
    if (payload.bodyweight.length === 0) return null;
    return { contents: buildBodyweightCsv(payload.bodyweight), filenamePrefix: 'incline-bodyweight' };
  }
  if (section === 'bodyMeasurements') {
    if (payload.bodyMeasurements.length === 0) return null;
    return { contents: buildMeasurementsCsv(payload.bodyMeasurements), filenamePrefix: 'incline-measurements' };
  }
  if (section === 'routines') {
    if (payload.routines.length === 0) return null;
    return { contents: buildRoutinesCsv(payload.routines), filenamePrefix: 'incline-routines' };
  }
  if (section === 'meals') {
    if (payload.meals.length === 0) return null;
    return { contents: buildMealsCsv(payload.meals), filenamePrefix: 'incline-meals' };
  }
  if (section === 'friends') {
    if (countFriends(payload.friends) === 0) return null;
    return { contents: buildFriendsCsv(payload.friends), filenamePrefix: 'incline-friends' };
  }
  if (payload.customExercises.length === 0) return null;
  return { contents: buildCustomExercisesCsv(payload.customExercises), filenamePrefix: 'incline-exercises' };
}

export function buildExportJson(payload: ExportPayload): string {
  return `${JSON.stringify(payload, null, 2)}\n`;
}

export function stampFilename(prefix: string, ext: 'csv' | 'json', at = new Date()): string {
  const y = at.getFullYear();
  const m = String(at.getMonth() + 1).padStart(2, '0');
  const d = String(at.getDate()).padStart(2, '0');
  return `${prefix}-${y}${m}${d}.${ext}`;
}
