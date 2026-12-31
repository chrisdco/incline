import { asRepQuality } from '@/contracts/coaching/rep-quality';
import { twinOf } from '@/contracts/catalog/same-lift';
import { DEFAULT_ACCOUNT_VISIBILITY, isAccountVisibility, isAudience, resolveVisibility } from '@/contracts/social/visibility';
import { PINNED_LIFTS_MAX } from '@/contracts/social/profile';
import { openDatabase } from '../client';
import type { Tx } from '../write';
import { ghostWorkingSql } from '@/lib/session-ghost';
import { isSetType } from '../types';
import { exerciseRefKeyFromRow } from '@/sync/exercise-ref';
import type {
  Category,
  Difficulty,
  Equipment,
  Exercise,
  ExperienceLevel,
  Goal,
  MovementPattern,
  MuscleGroup,
  SetEntry,
  SetType,
  TemplateExercise,
  Unit,
  UserProfile,
  WorkoutLog,
  WorkoutTemplate,
} from '../types';

/* ------------------------------- row types ------------------------------- */
export interface ExerciseRow {
  id: number;
  name: string;
  primary_muscle: string;
  movement_pattern: string | null;
  equipment: string;
  category: string;
  is_compound: number;
  is_custom: number;
  source: string;
  external_id: string | null;
  difficulty: string | null;
  default_rest_seconds: number;
  tips: string | null;
  search_text: string | null;
  uuid: string | null;
  deleted_at: number | null;
  created_at: number;
  updated_at: number;
}
export interface AliasRow { alias: string }
export interface MuscleRow { muscle: string }
export interface InstructionRow { step: number; text: string }
export interface TemplateRow {
  id: number;
  name: string;
  description: string;
  category: string;
  difficulty: string;
  estimated_minutes: number;
  source_workout?: string | null;
  is_custom: number;
  uuid: string | null;
  deleted_at: number | null;
  created_at: number;
  updated_at: number;
}
export interface TemplateExerciseRow {
  id: number;
  template_id: number;
  exercise_id: number;
  sort_order: number;
  target_sets: number;
  target_reps_min: number;
  target_reps_max: number;
  rest_seconds: number;
  notes: string;
  superset_group: number | null;
  /** Warm-up rows created ahead of the working sets (028); 0 = none. */
  warmup_sets?: number | null;
  uuid: string | null;
  updated_at: number | null;
  deleted_at: number | null;
}
export interface ProgramRow {
  id: number;
  name: string;
  description: string;
  weeks: number;
  is_custom: number;
  goal: string | null;
  body_goal: string | null;
  key_lifts: string | null;
  steps_goal: number | null;
  uuid: string | null;
  deleted_at: number | null;
  created_at: number;
  updated_at: number;
}
export interface ProgramWorkoutRow {
  id: number;
  program_id: number;
  template_id: number;
  week: number;
  day: number;
  sort_order: number;
  uuid: string | null;
  deleted_at: number | null;
  updated_at: number | null;
}

export interface LogRow {
  id: number;
  template_id: number | null;
  name: string;
  started_at: number;
  ended_at: number | null;
  duration_seconds: number;
  total_volume: number;
  unit: string;
  notes: string;
  /** 022: gyms.uuid; absent on rows read before the migration. */
  gym_uuid?: string | null;
  /** 036: who sees this one; null = Privacy. */
  audience?: string | null;
  uuid: string | null;
  deleted_at: number | null;
  created_at: number;
  updated_at: number;
}
export interface SetRow {
  id: number;
  workout_log_id: number;
  exercise_id: number;
  set_index: number;
  weight: number;
  reps: number;
  completed: number;
  rest_seconds: number | null;
  superset_group: number | null;
  set_type?: string | null;
  rpe?: number | null;
  rep_quality?: string | null;
  /** Display order of the exercise group (018, local-only). NULL = insertion order. */
  sort_order?: number | null;
  uuid: string | null;
  deleted_at: number | null;
  created_at: number;
  updated_at: number;
}
export interface ProfileRow {
  id: number;
  name: string;
  goal: string;
  bodyweight: number | null;
  unit: string;
  experience_level: string;
  onboarding_completed: number;
  avatar_url: string | null;
  uuid: string | null;
  deleted_at: number | null;
  updated_at: number;
  handle?: string | null;
  bio?: string | null;
  banner_url?: string | null;
  account_visibility?: string | null;
  visibility?: string | null;
  pinned_lifts?: string | null;
}

export function parsePinnedLifts(raw: unknown): string[] {
  let v: unknown = raw;
  if (typeof raw === 'string') {
    try {
      v = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, PINNED_LIFTS_MAX) : [];
}

/* ------------------------------- session types ------------------------------- */
export interface SessionSet extends SetEntry {
  exerciseName: string;
  primaryMuscle: MuscleGroup;
  /** Cross-device exercise key; resolves the per-exercise weight unit. */
  exerciseRefKey: string | null;
}
export interface SessionWorkout extends WorkoutLog {
  sets: SessionSet[];
}

/* ------------------------------- helpers ------------------------------- */
export type DB = Awaited<ReturnType<typeof openDatabase>>;

/**
 * Built-in exercises have no picture or steps of their own; they borrow them
 * from their exact catalog twin (contracts/catalog/same-lift), so "Dumbbell
 * Fly" shows a dumbbell fly. Two queries for the whole list, only when needed.
 */
async function withTwinMedia(db: DB, list: Exercise[]): Promise<Exercise[]> {
  const need = list.filter((e) => (!e.imageUrl || e.instructions.length === 0) && twinOf(e.externalId)?.includes('/'));
  if (!need.length) return list;
  const twins = [...new Set(need.map((e) => twinOf(e.externalId)!))];
  const ph = twins.map(() => '?').join(',');
  const [imgs, steps] = await Promise.all([
    db.getAllAsync<{ external_id: string; url: string }>(
      `SELECT e.external_id, i.url FROM exercises e JOIN exercise_images i ON i.exercise_id = e.id AND i.is_primary = 1 WHERE e.external_id IN (${ph})`,
      ...twins,
    ),
    db.getAllAsync<{ external_id: string; text: string }>(
      `SELECT e.external_id, s.text FROM exercises e JOIN exercise_instructions s ON s.exercise_id = e.id WHERE e.external_id IN (${ph}) ORDER BY e.external_id, s.step`,
      ...twins,
    ),
  ]);
  const img = new Map(imgs.map((r) => [r.external_id, r.url]));
  const text = new Map<string, string[]>();
  for (const r of steps) text.set(r.external_id, [...(text.get(r.external_id) ?? []), r.text]);
  return list.map((e) => {
    const twin = twinOf(e.externalId);
    if (!twin || !need.includes(e)) return e;
    return {
      ...e,
      imageUrl: e.imageUrl ?? img.get(twin) ?? null,
      instructions: e.instructions.length ? e.instructions : text.get(twin) ?? [],
    };
  });
}

export async function mapExercise(db: DB, row: ExerciseRow): Promise<Exercise> {
  const aliases = (await db.getAllAsync<AliasRow>('SELECT alias FROM exercise_aliases WHERE exercise_id = ? ORDER BY id', row.id)).map((r) => r.alias);
  const secondaryMuscles = (await db.getAllAsync<MuscleRow>('SELECT muscle FROM exercise_secondary_muscles WHERE exercise_id = ? ORDER BY id', row.id)).map((r) => r.muscle as MuscleGroup);
  const instructions = (await db.getAllAsync<InstructionRow>('SELECT step, text FROM exercise_instructions WHERE exercise_id = ? ORDER BY step', row.id)).map((r) => r.text);
  const imgRow = await db.getFirstAsync<{ url: string }>('SELECT url FROM exercise_images WHERE exercise_id = ? AND is_primary = 1 LIMIT 1', row.id);
  const [mapped] = await withTwinMedia(db, [{
    id: row.id,
    name: row.name,
    aliases,
    primaryMuscle: row.primary_muscle as MuscleGroup,
    secondaryMuscles,
    movementPattern: row.movement_pattern as MovementPattern | null,
    equipment: row.equipment as Equipment,
    category: row.category as Category,
    isCompound: !!row.is_compound,
    isCustom: !!row.is_custom,
    source: row.source as 'seed' | 'exercisedb' | 'custom',
    externalId: row.external_id,
    difficulty: row.difficulty,
    defaultRestSeconds: row.default_rest_seconds,
    instructions,
    tips: row.tips,
    imageUrl: imgRow?.url ?? null,
    refKey: exerciseRefKeyFromRow(row.id, row),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }]);
  return mapped!;
}

/**
 * Batch-map exercise rows: 4 queries total regardless of row count.
 * `mapExercise` above is 4 queries PER row — never use it in a loop over
 * the catalog (pick screen opened 1200+ queries; see fix/pick-exercise-perf).
 */
export async function mapExerciseRows(db: DB, rows: ExerciseRow[]): Promise<Exercise[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const placeholders = ids.map(() => '?').join(',');
  const [aliasRows, muscleRows, instrRows, imgRows] = await Promise.all([
    db.getAllAsync<{ exercise_id: number; alias: string }>(
      `SELECT exercise_id, alias FROM exercise_aliases WHERE exercise_id IN (${placeholders}) ORDER BY id`, ...ids,
    ),
    db.getAllAsync<{ exercise_id: number; muscle: string }>(
      `SELECT exercise_id, muscle FROM exercise_secondary_muscles WHERE exercise_id IN (${placeholders}) ORDER BY id`, ...ids,
    ),
    db.getAllAsync<{ exercise_id: number; text: string }>(
      `SELECT exercise_id, text FROM exercise_instructions WHERE exercise_id IN (${placeholders}) ORDER BY step`, ...ids,
    ),
    db.getAllAsync<{ exercise_id: number; url: string }>(
      `SELECT exercise_id, url FROM exercise_images WHERE exercise_id IN (${placeholders}) AND is_primary = 1`, ...ids,
    ),
  ]);
  const aliasMap = new Map<number, string[]>();
  for (const r of aliasRows) {
    if (!aliasMap.has(r.exercise_id)) aliasMap.set(r.exercise_id, []);
    aliasMap.get(r.exercise_id)!.push(r.alias);
  }
  const muscleMap = new Map<number, MuscleGroup[]>();
  for (const r of muscleRows) {
    if (!muscleMap.has(r.exercise_id)) muscleMap.set(r.exercise_id, []);
    muscleMap.get(r.exercise_id)!.push(r.muscle as MuscleGroup);
  }
  const instrMap = new Map<number, string[]>();
  for (const r of instrRows) {
    if (!instrMap.has(r.exercise_id)) instrMap.set(r.exercise_id, []);
    instrMap.get(r.exercise_id)!.push(r.text);
  }
  const imgMap = new Map<number, string>();
  for (const r of imgRows) imgMap.set(r.exercise_id, r.url);
  return withTwinMedia(db, rows.map((row) => ({
    id: row.id,
    name: row.name,
    aliases: aliasMap.get(row.id) ?? [],
    primaryMuscle: row.primary_muscle as MuscleGroup,
    secondaryMuscles: muscleMap.get(row.id) ?? [],
    movementPattern: row.movement_pattern as MovementPattern | null,
    equipment: row.equipment as Equipment,
    category: row.category as Category,
    isCompound: !!row.is_compound,
    isCustom: !!row.is_custom,
    source: row.source as 'seed' | 'exercisedb' | 'custom',
    externalId: row.external_id,
    difficulty: row.difficulty,
    defaultRestSeconds: row.default_rest_seconds,
    instructions: instrMap.get(row.id) ?? [],
    tips: row.tips,
    imageUrl: imgMap.get(row.id) ?? null,
    refKey: exerciseRefKeyFromRow(row.id, row),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  })));
}

export function mapSet(r: SetRow): SetEntry {
  const setType: SetType = isSetType(r.set_type) ? r.set_type : 'working';
  return {
    id: r.id,
    workoutLogId: r.workout_log_id,
    exerciseId: r.exercise_id,
    setIndex: r.set_index,
    weight: r.weight,
    reps: r.reps,
    completed: !!r.completed,
    restSeconds: r.rest_seconds,
    supersetGroup: r.superset_group ?? null,
    setType,
    rpe: typeof r.rpe === 'number' && r.rpe >= 1 && r.rpe <= 10 ? Math.round(r.rpe) : null,
    repQuality: asRepQuality(r.rep_quality),
    createdAt: r.created_at,
  };
}

export function mapLog(r: LogRow): WorkoutLog {
  return {
    id: r.id,
    uuid: r.uuid,
    templateId: r.template_id,
    name: r.name,
    startedAt: r.started_at,
    endedAt: r.ended_at,
    durationSeconds: r.duration_seconds,
    totalVolume: r.total_volume,
    unit: r.unit as Unit,
    notes: r.notes,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    isComplete: r.ended_at != null,
    gymUuid: r.gym_uuid ?? null,
    audience: isAudience(r.audience) ? r.audience : r.audience ? 'only_me' : null,
  };
}

export function mapProfile(r: ProfileRow): UserProfile {
  return {
    id: r.id,
    name: r.name,
    goal: r.goal as Goal,
    bodyweight: r.bodyweight,
    unit: r.unit as Unit,
    experienceLevel: (r.experience_level as ExperienceLevel) ?? 'intermediate',
    onboardingCompleted: !!r.onboarding_completed,
    avatarUrl: r.avatar_url ?? null,
    updatedAt: r.updated_at,
    handle: r.handle ?? null,
    bio: r.bio ?? '',
    bannerUrl: r.banner_url ?? null,
    accountVisibility: isAccountVisibility(r.account_visibility) ? r.account_visibility : DEFAULT_ACCOUNT_VISIBILITY,
    visibility: resolveVisibility(r.visibility),
    pinnedLifts: parsePinnedLifts(r.pinned_lifts),
  };
}

export function mapTemplate(t: TemplateRow, exercises: TemplateExercise[]): WorkoutTemplate {
  return {
    id: t.id,
    name: t.name,
    description: t.description,
    category: t.category,
    difficulty: t.difficulty as Difficulty,
    estimatedMinutes: t.estimated_minutes,
    isCustom: !!t.is_custom,
    sourceWorkout: t.source_workout ?? null,
    createdAt: t.created_at,
    updatedAt: t.updated_at,
    exercises,
  };
}

export function isSubsequence(needle: string, hay: string): boolean {
  let i = 0;
  for (const ch of hay) {
    if (ch === needle[i]) i++;
    if (i === needle.length) return true;
  }
  return i === needle.length;
}

/**
 * Weight × reps of a workout's finished sets that the server has and this phone
 * can't show yet, because their exercise is not here (the catalog comes once a
 * day). Without them a total worked out here is too low, and it would upload.
 */
export function missingSetVolumeSql(logUuid: string): string {
  return `(SELECT COALESCE(SUM(json_extract(b.row, '$.weight') * json_extract(b.row, '$.reps')), 0) FROM sync_base b
    WHERE b.table_name = 'set_entries'
      AND b.row_uuid IN (SELECT r.key FROM schema_meta m, json_each(m.value, '$.retry') r WHERE m.key = 'sync_cursor:set_entries')
      AND NOT EXISTS (SELECT 1 FROM set_entries x WHERE x.uuid = b.row_uuid)
      AND json_extract(b.row, '$.workout_log_id') = ${logUuid}
      AND json_extract(b.row, '$.completed') = 1 AND json_extract(b.row, '$.deleted_at') IS NULL)`;
}

export async function recomputeVolume(logId: number, tx: Tx): Promise<void> {
  const r = await tx.getFirstAsync<{ v: number }>(
    `SELECT COALESCE(SUM(weight * reps), 0) + ${missingSetVolumeSql('(SELECT uuid FROM workout_logs WHERE id = ?)')} as v
     FROM set_entries WHERE workout_log_id = ? AND completed = 1 AND deleted_at IS NULL`,
    logId, logId,
  );
  await tx.runAsync('UPDATE workout_logs SET total_volume = ?, updated_at = ? WHERE id = ?', r?.v ?? 0, Date.now(), logId);
}

/**
 * Working-set volume per log, derived from set rows (total_volume stays the
 * all-completed-sets figure so full information is never lost). One GROUP BY
 * over the `idx_set_entries_log` index — cheap at any realistic log count.
 * Displays (progress, recaps, ghost deltas, milestones) use this; stored
 * total_volume is the full-fidelity record used by export/sync.
 */
export async function getWorkingVolumes(logIds: number[]): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  const ids = [...new Set(logIds.filter((id) => Number.isInteger(id)))];
  if (ids.length === 0) return out;
  const db = await openDatabase();
  const placeholders = ids.map(() => '?').join(',');
  const rows = await db.getAllAsync<{ workout_log_id: number; v: number }>(
    `SELECT s.workout_log_id, COALESCE(SUM(s.weight * s.reps), 0) as v
     FROM set_entries s
     WHERE s.workout_log_id IN (${placeholders}) AND ${ghostWorkingSql()}
     GROUP BY s.workout_log_id`,
    ...ids,
  );
  for (const r of rows) out.set(r.workout_log_id, r.v);
  for (const id of ids) if (!out.has(id)) out.set(id, 0);
  return out;
}

/** Single-log convenience over getWorkingVolumes. */
export async function getWorkingVolume(logId: number): Promise<number> {
  return (await getWorkingVolumes([logId])).get(logId) ?? 0;
}

export async function getSessionSets(logId: number): Promise<SessionSet[]> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<SetRow & {
    exercise_name: string;
    primary_muscle: string;
    ex_is_custom: number;
    ex_uuid: string | null;
    ex_external_id: string | null;
  }>(
    `SELECT s.*, e.name as exercise_name, e.primary_muscle,
            e.is_custom as ex_is_custom, e.uuid as ex_uuid, e.external_id as ex_external_id
     FROM set_entries s JOIN exercises e ON e.id = s.exercise_id
     WHERE s.workout_log_id = ? AND s.deleted_at IS NULL
     ORDER BY MIN(COALESCE(s.sort_order, s.id)) OVER (PARTITION BY s.exercise_id), s.exercise_id, s.set_index, s.id`,
    logId,
  );
  return rows.map((r) => ({
    ...mapSet(r),
    exerciseName: r.exercise_name,
    primaryMuscle: r.primary_muscle as MuscleGroup,
    exerciseRefKey: exerciseRefKeyFromRow(r.exercise_id, {
      is_custom: r.ex_is_custom,
      uuid: r.ex_uuid,
      external_id: r.ex_external_id,
    }),
  }));
}
