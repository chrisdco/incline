import type { TopSetSample } from '@/coaching/reason';
import { gymAliasMatches } from '@/contracts/catalog/same-lift';
import { openDatabase } from '../client';
import { newUuid } from '@/lib/uuid';
import { buildSearchText, prefilterTerms, rankExercises } from '@/lib/exercise-search';

export { rankExercises };
import { enqueueSync } from '@/sync/outbox';
import { mutate, type Tx } from '../write';
import type {
  Category,
  Equipment,
  Exercise,
  ExerciseHistoryRow,
  MovementPattern,
  MuscleGroup,
  SearchHit,
  SetEntry,
} from '../types';
import {
  type ExerciseRow,
  mapExercise,
  mapExerciseRows,
  mapSet,
  type SetRow,
} from './helpers';
import { WORKING_PR_PREDICATE } from './coaching/prs';
import type { LiftSet } from '@/contracts/progress/exercise-progress';

export async function listExercises(): Promise<Exercise[]> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<ExerciseRow>(
    'SELECT * FROM exercises WHERE deleted_at IS NULL ORDER BY name',
  );
  return mapExerciseRows(db, rows);
}

export async function getExercise(id: number): Promise<Exercise | null> {
  const db = await openDatabase();
  const row = await db.getFirstAsync<ExerciseRow>(
    'SELECT * FROM exercises WHERE id = ? AND deleted_at IS NULL',
    id,
  );
  return row ? mapExercise(db, row) : null;
}

export async function getExerciseByExternalId(externalId: string): Promise<Exercise | null> {
  const db = await openDatabase();
  const row = await db.getFirstAsync<ExerciseRow>(
    'SELECT * FROM exercises WHERE external_id = ? AND deleted_at IS NULL',
    externalId,
  );
  return row ? mapExercise(db, row) : null;
}

/** Most recently trained exercises (by session start), for pickers. */
export async function getRecentExercises(limit = 10): Promise<Exercise[]> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<ExerciseRow>(
    `SELECT e.* FROM set_entries s
     JOIN workout_logs w ON w.id = s.workout_log_id
     JOIN exercises e ON e.id = s.exercise_id
     WHERE s.deleted_at IS NULL AND w.deleted_at IS NULL
       AND e.deleted_at IS NULL AND s.completed = 1 AND w.ended_at IS NOT NULL
      GROUP BY s.exercise_id ORDER BY MAX(w.started_at) DESC LIMIT ?`,
    limit,
  );
  return mapExerciseRows(db, rows);
}

/**
 * Names for the AI to pick from (template edits): what the user has logged
 * first, then custom, then seed, then imported. Names only, one query.
 */
export async function listExerciseNamesForAi(limit = 150): Promise<string[]> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<{ name: string }>(
    `SELECT e.name FROM exercises e
     LEFT JOIN (SELECT exercise_id, MAX(id) AS last FROM set_entries WHERE deleted_at IS NULL GROUP BY exercise_id) u
       ON u.exercise_id = e.id
     WHERE e.deleted_at IS NULL
     ORDER BY (u.last IS NOT NULL) DESC, e.is_custom DESC, (e.source = 'seed') DESC, e.name
     LIMIT ?`,
    limit,
  );
  return rows.map((r) => r.name);
}

export interface ExerciseFilters {
  muscle?: MuscleGroup;
  equipment?: Equipment;
  pattern?: MovementPattern;
}

/**
 * Tokenized exercise search with typo tolerance and recency boost.
 *
 * Pipeline: normalize → tokenize → SQL candidate prefilter on `search_text`
 * (OR over tokens; NULL blobs always pass so legacy/diaticritic rows are
 * never silently dropped) → JS ranking (exact/prefix/substring/fuzzy per
 * field, AND across tokens) → recency boost → sort.
 *
 * Bands preserve the old precedence (name > alias > muscle > equipment >
 * pattern); a fuzzy name hit still outranks an exact muscle hit because name
 * intent is stronger. Recency (the Hevy move) adds +12 top-10 / +6 next-40.
 */
export async function searchExercises(
  query: string,
  filters?: ExerciseFilters,
  options?: { recentIds?: number[] },
): Promise<SearchHit[]> {
  const db = await openDatabase();
  // Query tokens plus vocabulary alternatives ("abs" also looks for "core").
  const tokens = prefilterTerms(query);
  const where: string[] = [];
  const args: (string | number)[] = [];
  if (filters?.muscle) { where.push('primary_muscle = ?'); args.push(filters.muscle); }
  if (filters?.equipment) { where.push('equipment = ?'); args.push(filters.equipment); }
  if (filters?.pattern) { where.push('movement_pattern = ?'); args.push(filters.pattern); }
  let sql = 'SELECT * FROM exercises';
  // Tokens are [a-z0-9]+ by construction (normalizer strips the rest), so
  // LIKE needs no ESCAPE clause.
  // Gym names the catalog doesn't use ("pec deck") reach their exercise by id.
  const aliasIds = tokens.length ? gymAliasMatches(query) : [];
  const prefilter = [
    ...tokens.map(() => `search_text LIKE '%' || ? || '%'`),
    ...(aliasIds.length ? [`external_id IN (${aliasIds.map(() => '?').join(',')})`] : []),
  ].join(' OR ');
  const clauses = [...where, 'deleted_at IS NULL'];
  if (prefilter) clauses.push(`(search_text IS NULL OR (${prefilter}))`);
  sql += ' WHERE ' + clauses.join(' AND ');
  sql += ' ORDER BY name';
  let rows = await db.getAllAsync<ExerciseRow>(sql, ...args, ...tokens, ...aliasIds);
  if (rows.length === 0 && tokens.length > 0) {
    // Prefilter is substring-only, so a fully-typo'd query matches nothing.
    // Fall back to the full set and let the fuzzy ranker decide — bounded
    // cost, only on otherwise-empty results.
    const fallback = [...where, 'deleted_at IS NULL'].join(' AND ');
    rows = await db.getAllAsync<ExerciseRow>(
      `SELECT * FROM exercises WHERE ${fallback} ORDER BY name`,
      ...args,
    );
  }

  // Batch-map (4 queries total, no N+1) then rank in JS.
  const exercises = await mapExerciseRows(db, rows);
  return rankExercises(exercises, query, options?.recentIds);
}


/**
 * Best catalog match per AI-proposed name, from one catalog read (no query
 * per name). Only name/alias hits count: "Row" must not resolve to a random
 * back exercise through a muscle match.
 */
export async function resolveExerciseNames(names: string[]): Promise<Map<string, Exercise | null>> {
  const out = new Map<string, Exercise | null>();
  const unique = [...new Set(names)];
  if (unique.length === 0) return out;
  const db = await openDatabase();
  const rows = await db.getAllAsync<ExerciseRow>('SELECT * FROM exercises WHERE deleted_at IS NULL ORDER BY name');
  const catalog = await mapExerciseRows(db, rows);
  for (const name of unique) {
    const top = rankExercises(catalog, name)[0];
    out.set(name, top && (top.matchedOn === 'name' || top.matchedOn === 'alias') ? top.exercise : null);
  }
  return out;
}

export interface CreateCustomExerciseInput {
  name: string;
  primaryMuscle: MuscleGroup;
  secondaryMuscles?: MuscleGroup[];
  movementPattern: MovementPattern;
  equipment: Equipment;
  category: Category;
  isCompound?: boolean;
  instructions?: string[];
  tips?: string;
  aliases?: string[];
}

export async function createCustomExercise(input: CreateCustomExerciseInput): Promise<number> {
  const tables = ['exercises', 'exercise_aliases', 'exercise_secondary_muscles', 'exercise_instructions'] as const;
  return mutate(tables, (tx) => insertCustomExercise(tx, input));
}

/** `movementPattern` null: not known. */
export async function insertCustomExercise(tx: Tx, input: Omit<CreateCustomExerciseInput, 'movementPattern'> & { movementPattern: MovementPattern | null }): Promise<number> {
  const now = Date.now();
  const uuid = newUuid();
  const res = await tx.runAsync(
    `INSERT INTO exercises (name, primary_muscle, movement_pattern, equipment, category, is_compound, is_custom, source, tips, search_text, uuid, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, 'custom', ?, ?, ?, ?, ?)`,
    input.name, input.primaryMuscle, input.movementPattern, input.equipment, input.category, input.isCompound ? 1 : 0, input.tips ?? '',
    buildSearchText({ name: input.name, primaryMuscle: input.primaryMuscle, equipment: input.equipment, pattern: input.movementPattern, category: input.category }),
    uuid, now, now,
  );
  const newId = res.lastInsertRowId;
  for (const alias of (input.aliases ?? [])) {
    await tx.runAsync(`INSERT INTO exercise_aliases (exercise_id, alias) VALUES (?, ?)`, newId, alias.toLowerCase());
  }
  for (const muscle of (input.secondaryMuscles ?? [])) {
    await tx.runAsync(`INSERT INTO exercise_secondary_muscles (exercise_id, muscle) VALUES (?, ?)`, newId, muscle);
  }
  for (let i = 0; i < (input.instructions ?? []).length; i++) {
    await tx.runAsync(`INSERT INTO exercise_instructions (exercise_id, step, text) VALUES (?, ?, ?)`, newId, i + 1, input.instructions![i]);
  }
  await enqueueSync('user_exercises', uuid, 'upsert', {
    name: input.name,
    primary_muscle: input.primaryMuscle,
    movement_pattern: input.movementPattern,
    equipment: input.equipment,
    category: input.category,
    is_compound: input.isCompound ? 1 : 0,
    tips: input.tips ?? '',
    aliases: input.aliases ?? [],
    secondary_muscles: input.secondaryMuscles ?? [],
    instructions: input.instructions ?? [],
    created_at: now,
    updated_at: now,
    deleted_at: null,
  }, tx);
  return newId;
}

export async function deleteCustomExercise(id: number): Promise<void> {
  const now = Date.now();
  await mutate(['exercises'], async (tx) => {
    const row = await tx.getFirstAsync<{ uuid: string | null }>(
      'SELECT uuid FROM exercises WHERE id = ? AND is_custom = 1',
      id,
    );
    await tx.runAsync(
      'UPDATE exercises SET deleted_at = ?, updated_at = ? WHERE id = ? AND is_custom = 1',
      now, now, id,
    );
    if (row?.uuid) {
      await enqueueSync('user_exercises', row.uuid, 'delete', {
        updated_at: now,
        deleted_at: now,
      }, tx);
    }
  });
}

/** List only user-created exercises (local SQLite), sorted by name. */
export async function listCustomExercises(): Promise<Exercise[]> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<ExerciseRow>(
    'SELECT * FROM exercises WHERE is_custom = 1 AND deleted_at IS NULL ORDER BY name',
  );
  return mapExerciseRows(db, rows);
}

/** Logged sets + template usages for an exercise (0 = safe to delete). */
export async function getCustomExerciseUsage(exerciseId: number): Promise<number> {
  const db = await openDatabase();
  const row = await db.getFirstAsync<{ c: number }>(
    `SELECT
       (SELECT COUNT(*) FROM set_entries WHERE exercise_id = ? AND deleted_at IS NULL) +
       (SELECT COUNT(*) FROM template_exercises WHERE exercise_id = ? AND deleted_at IS NULL) AS c`,
    exerciseId, exerciseId,
  );
  return row?.c ?? 0;
}

export async function updateExerciseDefaultRest(exerciseId: number, seconds: number): Promise<void> {
  await mutate(['exercises'], async (tx) => {
    await tx.runAsync('UPDATE exercises SET default_rest_seconds = ?, updated_at = ? WHERE id = ?', seconds, Date.now(), exerciseId);
  });
}

export async function getExerciseDefaultRest(exerciseId: number): Promise<number> {
  const db = await openDatabase();
  const row = await db.getFirstAsync<{ default_rest_seconds: number }>(
    'SELECT default_rest_seconds FROM exercises WHERE id = ?',
    exerciseId,
  );
  return row?.default_rest_seconds ?? 0;
}

/**
 * Ensure an exercise exists in local SQLite by external_id.
 * If it exists, return its local id. If not, insert it and return the new id.
 * Used when picking exercises from Supabase — saves locally for workout logging.
 */
export async function ensureExerciseExists(
  exercise: {
    name: string;
    primaryMuscle: MuscleGroup;
    secondaryMuscles?: MuscleGroup[];
    movementPattern?: MovementPattern | null;
    equipment: Equipment;
    category: Category;
    isCompound: boolean;
    instructions?: string[];
    tips?: string | null;
    defaultRestSeconds?: number;
  },
  externalId: string,
): Promise<number> {
  const db = await openDatabase();
  const existing = await db.getFirstAsync<{ id: number }>(
    'SELECT id FROM exercises WHERE external_id = ?',
    externalId,
  );
  if (existing) return existing.id;

  const now = Date.now();
  return mutate(['exercises', 'exercise_secondary_muscles', 'exercise_instructions'], async (tx) => {
    const res = await tx.runAsync(
       `INSERT INTO exercises (name, primary_muscle, movement_pattern, equipment, category, is_compound, is_custom, source, external_id, difficulty, default_rest_seconds, tips, search_text, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, 'exercisedb', ?, 'intermediate', ?, '', ?, ?, ?)`,
      exercise.name, exercise.primaryMuscle, exercise.movementPattern ?? 'isolation', exercise.equipment,
      exercise.category, exercise.isCompound ? 1 : 0, externalId,
      exercise.defaultRestSeconds ?? 90,
      buildSearchText({ name: exercise.name, primaryMuscle: exercise.primaryMuscle, equipment: exercise.equipment, pattern: exercise.movementPattern, category: exercise.category }),
      now, now,
    );
    const id = res.lastInsertRowId as number;

    // Secondary muscles
    for (const muscle of exercise.secondaryMuscles ?? []) {
      await tx.runAsync(
        'INSERT INTO exercise_secondary_muscles (exercise_id, muscle) VALUES (?, ?)',
        id, muscle,
      );
    }

    // Instructions
    for (let i = 0; i < (exercise.instructions ?? []).length; i++) {
      await tx.runAsync(
        'INSERT INTO exercise_instructions (exercise_id, step, text) VALUES (?, ?, ?)',
        id, i + 1, exercise.instructions![i],
      );
    }

    return id;
  });
}

/** Most recent completed sets for an exercise (used for carry-over values). */
export async function getLastSetsForExercise(exerciseId: number): Promise<SetEntry[]> {
  const map = await getLastSetsForExercises([exerciseId]);
  return map[exerciseId] ?? [];
}

/**
 * Batch last-session sets for many exercises (avoids N+1 on workout start).
 * `working` (default): working sets of the last session with the exercise.
 * `warmup`: warm-ups of the last session that logged warm-ups for it.
 */
export async function getLastSetsForExercises(
  exerciseIds: number[],
  kind: 'working' | 'warmup' = 'working',
): Promise<Record<number, SetEntry[]>> {
  const out: Record<number, SetEntry[]> = {};
  const ids = [...new Set(exerciseIds.filter((id) => id > 0))];
  for (const id of ids) out[id] = [];
  if (ids.length === 0) return out;

  const db = await openDatabase();
  const placeholders = ids.map(() => '?').join(',');
  const done = (set: string, log: string) =>
    `${set}.completed = 1 AND ${set}.deleted_at IS NULL
       AND ${kind === 'warmup' ? `${set}.set_type = 'warmup'` : `(${set}.set_type IS NULL OR ${set}.set_type = 'working')`}
       AND ${log}.ended_at IS NOT NULL AND ${log}.deleted_at IS NULL`;
  // The last day is worked out once per exercise. As a subquery on every set
  // it read the whole history again for each one (300 ms after three years).
  const rows = await db.getAllAsync<SetRow & { done_at: number }>(
    `WITH last AS (
       SELECT s2.exercise_id, MAX(w2.started_at) AS at
       FROM set_entries s2 JOIN workout_logs w2 ON w2.id = s2.workout_log_id
       WHERE s2.exercise_id IN (${placeholders}) AND ${done('s2', 'w2')}
       GROUP BY s2.exercise_id
     )
     SELECT s.*, w.started_at AS done_at
     FROM last
     JOIN workout_logs w ON w.started_at = last.at
     JOIN set_entries s ON s.workout_log_id = w.id AND s.exercise_id = last.exercise_id
     WHERE ${done('s', 'w')}
     ORDER BY s.exercise_id, s.set_index, s.created_at DESC, s.id`,
    ...ids,
  );

  for (const row of rows) {
    // The day of the workout, not of the typing: a set added or moved later
    // must not make an old lift look recent (comeback rule).
    (out[row.exercise_id] ??= []).push({ ...mapSet(row), createdAt: row.done_at });
  }
  return out;
}

/**
 * Heaviest working set of each of the last `sessions` finished sessions per
 * exercise, newest first. One query for all ids (coaching reasons / plateau).
 */
export async function getRecentTopSetsForExercises(
  exerciseIds: number[],
  sessions: number,
): Promise<Record<number, TopSetSample[]>> {
  const out: Record<number, TopSetSample[]> = {};
  const ids = [...new Set(exerciseIds.filter((id) => id > 0))];
  for (const id of ids) out[id] = [];
  if (ids.length === 0 || sessions <= 0) return out;

  const db = await openDatabase();
  const placeholders = ids.map(() => '?').join(',');
  const rows = await db.getAllAsync<{
    exercise_id: number;
    started_at: number;
    weight: number;
    reps: number;
    top_reps: number;
    top_dirty: number;
  }>(
    `WITH per AS (
       SELECT s.exercise_id, w.started_at, s.weight, s.reps,
         SUM(s.reps) OVER (PARTITION BY s.exercise_id, w.id, s.weight) AS top_reps,
         SUM(CASE WHEN s.rep_quality = 'dirty' THEN 1 ELSE 0 END) OVER (PARTITION BY s.exercise_id, w.id, s.weight) AS top_dirty,
         ROW_NUMBER() OVER (PARTITION BY s.exercise_id, w.id ORDER BY s.weight DESC, s.reps DESC) AS rn_set
       FROM set_entries s
       JOIN workout_logs w ON w.id = s.workout_log_id
       WHERE s.exercise_id IN (${placeholders})
         AND s.completed = 1 AND s.deleted_at IS NULL AND s.weight > 0 AND s.reps > 0
         AND (s.set_type IS NULL OR s.set_type = 'working')
         AND w.ended_at IS NOT NULL AND w.deleted_at IS NULL
     ), tops AS (
       SELECT exercise_id, started_at, weight, reps, top_reps, top_dirty,
         ROW_NUMBER() OVER (PARTITION BY exercise_id ORDER BY started_at DESC) AS rn_sess
       FROM per WHERE rn_set = 1
     )
     SELECT exercise_id, started_at, weight, reps, top_reps, top_dirty FROM tops
     WHERE rn_sess <= ?
     ORDER BY exercise_id, started_at DESC`,
    ...ids,
    sessions,
  );
  for (const r of rows) {
    (out[r.exercise_id] ??= []).push({ startedAt: r.started_at, weight: r.weight, reps: r.reps, topReps: r.top_reps, topDirty: r.top_dirty });
  }
  return out;
}

export async function getExerciseHistory(exerciseId: number, limit = 10): Promise<ExerciseHistoryRow[]> {
  const db = await openDatabase();
  return db.getAllAsync<ExerciseHistoryRow>(
    `SELECT s.id as setId, w.id as workoutLogId, w.name as workoutName, w.started_at as startedAt, s.set_index as setIndex, s.weight, s.reps, s.completed as completed, s.rpe as rpe
     FROM set_entries s JOIN workout_logs w ON w.id = s.workout_log_id
     WHERE s.exercise_id = ? AND w.ended_at IS NOT NULL AND w.deleted_at IS NULL AND s.deleted_at IS NULL AND s.completed = 1
       AND (s.set_type IS NULL OR s.set_type = 'working')
     ORDER BY w.started_at DESC, s.set_index LIMIT ?`,
    exerciseId, limit,
  );
}

export interface ExercisePRSummary {
  heaviestWeight: number;
  best1RM: number;
  bestSetVolume: number;
  bestSessionVolume: number;
  heaviestWeightAt: number;
}

const EMPTY_PR_SUMMARY: ExercisePRSummary = {
  heaviestWeight: 0,
  best1RM: 0,
  bestSetVolume: 0,
  bestSessionVolume: 0,
  heaviestWeightAt: 0,
};

/** Optional scope for PR reads: one gym's workouts only (#243). Omitted = every gym. */
export interface PrScope {
  gymUuid?: string | null;
}

function gymScope(scope: PrScope | undefined): { sql: string; args: string[] } {
  return scope?.gymUuid ? { sql: ' AND w.gym_uuid = ?', args: [scope.gymUuid] } : { sql: '', args: [] };
}

export async function getExercisePRSummary(exerciseId: number, scope?: PrScope): Promise<ExercisePRSummary> {
  return (await getExercisePRSummaries([exerciseId], scope))[exerciseId] ?? { ...EMPTY_PR_SUMMARY };
}

/**
 * PR summaries for many exercises in three grouped queries (session open
 * used to run three per exercise). Exercises with no working history map to
 * zeros, same as the single-id call.
 */
export async function getExercisePRSummaries(
  exerciseIds: number[],
  scope?: PrScope,
): Promise<Record<number, ExercisePRSummary>> {
  const gym = gymScope(scope);
  const ids = [...new Set(exerciseIds)];
  const out: Record<number, ExercisePRSummary> = {};
  if (ids.length === 0) return out;
  for (const id of ids) out[id] = { ...EMPTY_PR_SUMMARY };
  const db = await openDatabase();
  const placeholders = ids.map(() => '?').join(',');

  const base = await db.getAllAsync<{
    exercise_id: number;
    max_weight: number;
    best_1rm: number;
    best_set_vol: number;
  }>(
    `SELECT s.exercise_id,
            MAX(s.weight) as max_weight,
            MAX(CASE WHEN s.reps <= 1 THEN s.weight
                     ELSE s.weight * (1.0 + s.reps / 30.0) END) as best_1rm,
            MAX(s.weight * s.reps) as best_set_vol
     FROM set_entries s JOIN workout_logs w ON w.id = s.workout_log_id
     WHERE s.exercise_id IN (${placeholders}) AND ${WORKING_PR_PREDICATE}${gym.sql}
     GROUP BY s.exercise_id`,
    ...ids,
    ...gym.args,
  );
  for (const r of base) {
    out[r.exercise_id] = {
      ...out[r.exercise_id],
      heaviestWeight: r.max_weight ?? 0,
      best1RM: Math.round((r.best_1rm ?? 0) * 100) / 100,
      bestSetVolume: r.best_set_vol ?? 0,
    };
  }

  // Best session volume: max over logs of sum(weight*reps) per exercise.
  const sessionVol = await db.getAllAsync<{ exercise_id: number; vol: number }>(
    `SELECT exercise_id, MAX(vol) as vol FROM (
       SELECT s.exercise_id, SUM(s.weight * s.reps) as vol
       FROM set_entries s JOIN workout_logs w ON w.id = s.workout_log_id
       WHERE s.exercise_id IN (${placeholders}) AND ${WORKING_PR_PREDICATE}${gym.sql}
       GROUP BY s.exercise_id, w.id
     ) GROUP BY exercise_id`,
    ...ids,
    ...gym.args,
  );
  for (const r of sessionVol) out[r.exercise_id].bestSessionVolume = r.vol ?? 0;

  // When the heaviest weight was (most recently) achieved.
  const atMax = await db.getAllAsync<{ exercise_id: number; at: number }>(
    `SELECT s.exercise_id, MAX(w.started_at) as at
     FROM set_entries s JOIN workout_logs w ON w.id = s.workout_log_id
     JOIN (
       SELECT s.exercise_id as eid, MAX(s.weight) as mw
       FROM set_entries s JOIN workout_logs w ON w.id = s.workout_log_id
       WHERE s.exercise_id IN (${placeholders}) AND ${WORKING_PR_PREDICATE}${gym.sql}
       GROUP BY s.exercise_id
     ) m ON m.eid = s.exercise_id AND s.weight = m.mw
     WHERE ${WORKING_PR_PREDICATE}${gym.sql}
     GROUP BY s.exercise_id`,
    ...ids,
    ...gym.args,
    ...gym.args,
  );
  for (const r of atMax) out[r.exercise_id].heaviestWeightAt = r.at ?? 0;

  return out;
}

export interface RepRecord {
  reps: number;
  weight: number;
}

export async function getExerciseRepRecords(exerciseId: number, scope?: PrScope): Promise<RepRecord[]> {
  const db = await openDatabase();
  const gym = gymScope(scope);
  const rows = await db.getAllAsync<{ reps: number; weight: number }>(
    `SELECT s.reps, MAX(s.weight) as weight
     FROM set_entries s JOIN workout_logs w ON w.id = s.workout_log_id
     WHERE s.exercise_id = ? AND ${WORKING_PR_PREDICATE}${gym.sql}
     GROUP BY s.reps ORDER BY s.reps`,
    exerciseId,
    ...gym.args,
  );
  return rows;
}

export interface ProgressionPoint {
  date: string;
  weight: number;
}

export interface ExerciseSeriesPoint {
  date: string;
  heaviestWeight: number;
  estimated1RM: number;
  setVolume: number;
}

export async function getExerciseProgression(exerciseId: number): Promise<ProgressionPoint[]> {
  const series = await getExerciseSeries(exerciseId);
  return series.map((p) => ({ date: p.date, weight: p.heaviestWeight }));
}

/**
 * Every completed working set of one lift as (local day, kg, reps): the input
 * for contracts/progress/exercise-progress. The day is the workout's, so a set
 * added later or a workout moved to another date still counts there. Three narrow columns, one query.
 */
export async function getExerciseLiftSets(exerciseId: number): Promise<LiftSet[]> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<{ d: string; weight: number; reps: number }>(
    `SELECT strftime('%Y-%m-%d', w.started_at / 1000, 'unixepoch', 'localtime') as d,
            s.weight as weight, s.reps as reps
     FROM set_entries s JOIN workout_logs w ON w.id = s.workout_log_id
     WHERE s.exercise_id = ? AND ${WORKING_PR_PREDICATE}
     ORDER BY w.started_at, s.set_index, s.id`,
    exerciseId,
  );
  return rows.map((r) => ({ date: r.d, weightKg: r.weight ?? 0, reps: r.reps ?? 0 }));
}

/** Daily bests for heaviest weight, estimated 1RM, and best set volume (completed sets only). */
export async function getExerciseSeries(exerciseId: number): Promise<ExerciseSeriesPoint[]> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<{
    w: string;
    weight: number;
    e1rm: number;
    set_vol: number;
  }>(
    `SELECT strftime('%Y-%m-%d', w.started_at / 1000, 'unixepoch', 'localtime') as w,
            MAX(s.weight) as weight,
            MAX(CASE WHEN s.reps <= 1 THEN s.weight
                     ELSE s.weight * (1.0 + s.reps / 30.0) END) as e1rm,
            MAX(s.weight * s.reps) as set_vol
     FROM set_entries s JOIN workout_logs w ON w.id = s.workout_log_id
     WHERE s.exercise_id = ? AND ${WORKING_PR_PREDICATE}
     GROUP BY w ORDER BY w`,
    exerciseId,
  );
  return rows.map((r) => ({
    date: r.w,
    heaviestWeight: r.weight,
    estimated1RM: Math.round(r.e1rm * 100) / 100,
    setVolume: Math.round(r.set_vol * 100) / 100,
  }));
}
