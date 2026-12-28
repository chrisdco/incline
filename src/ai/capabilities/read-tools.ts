import { isBodyGoal, isPlanGoal, sanitizeKeyLifts } from '@/contracts/plans/plan-goal';
import { shapePlanReport } from '@/contracts/plans/plan-report';
import { planSuggestions, shapeSuggestions, stallContext } from '@/contracts/plans/plan-adapt';
import { nextPlanOffer, shapeNextPlanOffer } from '@/contracts/plans/crowds';
import { isDumbbellExercise, resolveDumbbellLoad, type DumbbellLoad } from '@/contracts/coaching/dumbbell-load';
import type { Json, ToolSpec } from '@/contracts/ai/chat';
import { CHAT_READ_TOOLS } from '@/contracts/ai/chat-tools';
import {
  clampWeeks,
  shapeChangelog,
  shapeExerciseHistory,
  shapePersonalRecords,
  shapeProgressionReview,
  shapeTrainingSummary,
  shapeWorkoutDetail,
  shapeWorkoutList,
  shapeProfileIdentity,
  type NormSet,
} from '@/contracts/mcp/shape';
import {
  argDays,
  argLimit,
  argText,
  candidateExternalId,
  matchExercise,
  toUnit,
  unitLabel,
  type ExerciseCandidate,
  type Unit,
} from '@/contracts/mcp/tools';
import { STORAGE_KEYS } from '@/constants/config';
import { rankSearch } from '@/contracts/search/exercise-search';
import { DEFAULT_PROGRESSION_AUTONOMY, isProgressionAutonomy } from '@/contracts/coaching/progression';
import { shapeMemory } from '@/contracts/ai/memory';
import { openDatabase } from '@/db/client';
import { shapeHelp } from '@/contracts/help/help';
import { dayNumberOf, shapeNextWorkout } from '@/contracts/plans/next-workout';
import { shapeProgramList } from '@/contracts/plans/program-list';
import { loadProgressionInputs } from '@/db/queries/progression-read';

/**
 * The MCP read tools on device SQLite (AI-CHAT §3.4). Same names, schemas and
 * output shapes as incline-mcp (shared shapers in contracts/mcp/shape.ts).
 * Every read is batched (IN / GROUP BY), never a query per row, and results
 * are bounded top-N summaries. Weights are stored in kg; output is in the
 * user's unit.
 */
type Db = Awaited<ReturnType<typeof openDatabase>>;
type Args = Record<string, unknown>;

export class ToolInputError extends Error {}

const LOG_SCAN = 150;
const SET_SCAN = 5000;
const iso = (ms: number) => new Date(ms).toISOString();
const idArg = (args: Args, key: string): number | null => {
  const t = argText(args, key, 64);
  return t && /^\d+$/.test(t) ? Number(t) : null;
};
const ph = (n: number) => Array.from({ length: n }, () => '?').join(',');

async function unitOf(db: Db): Promise<Unit> {
  const row = await db.getFirstAsync<{ unit: string }>('SELECT unit FROM user_profile WHERE deleted_at IS NULL ORDER BY id LIMIT 1');
  return row?.unit === 'imperial' ? 'imperial' : 'metric';
}

async function secondaryFor(db: Db, ids: number[]): Promise<Map<number, string[]>> {
  const out = new Map<number, string[]>();
  if (!ids.length) return out;
  const rows = await db.getAllAsync<{ exercise_id: number; muscle: string }>(
    `SELECT exercise_id, muscle FROM exercise_secondary_muscles WHERE exercise_id IN (${ph(ids.length)})`,
    ...ids,
  );
  for (const r of rows) out.set(r.exercise_id, [...(out.get(r.exercise_id) ?? []), r.muscle]);
  return out;
}

/** Recent completed sets with workout dates: one log query, one set query, one muscle query. */
async function recentSets(db: Db, sinceMs?: number): Promise<NormSet[]> {
  const logs = await db.getAllAsync<{ id: number; started_at: number }>(
    `SELECT id, started_at FROM workout_logs WHERE deleted_at IS NULL ${sinceMs ? 'AND started_at >= ?' : ''}
     ORDER BY started_at DESC LIMIT ${LOG_SCAN}`,
    ...(sinceMs ? [sinceMs] : []),
  );
  if (!logs.length) return [];
  const started = new Map(logs.map((l) => [l.id, l.started_at]));
  const rows = await db.getAllAsync<{ workout_log_id: number; exercise_id: number; weight: number; reps: number; name: string; primary_muscle: string }>(
    `SELECT s.workout_log_id, s.exercise_id, s.weight, s.reps, e.name, e.primary_muscle
     FROM set_entries s JOIN exercises e ON e.id = s.exercise_id
     WHERE s.completed = 1 AND s.deleted_at IS NULL AND s.workout_log_id IN (${ph(logs.length)})
     ORDER BY s.created_at DESC LIMIT ${SET_SCAN}`,
    ...logs.map((l) => l.id),
  );
  const secondary = await secondaryFor(db, [...new Set(rows.map((r) => r.exercise_id))]);
  return rows.map((r) => ({
    logId: String(r.workout_log_id),
    startedAt: iso(started.get(r.workout_log_id)!),
    exerciseKey: String(r.exercise_id),
    exercise: r.name,
    weightKg: r.weight,
    reps: r.reps,
    primaryMuscle: r.primary_muscle ?? null,
    secondaryMuscles: secondary.get(r.exercise_id) ?? [],
  }));
}

/** Custom exercise ids seen by `candidates`, for search's `source` field. */
const customIds = new Set<number>();

/** What a dumbbell exercise's numbers mean on this device (synced pref). */
async function dumbbellLoadFor(db: Db, id: number, equipment: string): Promise<DumbbellLoad | null> {
  return (await dumbbellLoadsFor(db, [{ id, equipment }])).get(id) ?? null;
}

/** Batched: one exercises query for every dumbbell exercise in the list; others are left out. */
async function dumbbellLoadsFor(db: Db, list: readonly { id: number; equipment: string }[]): Promise<Map<number, DumbbellLoad>> {
  const out = new Map<number, DumbbellLoad>();
  const ids = list.filter((x) => isDumbbellExercise(x.equipment)).map((x) => x.id);
  if (!ids.length) return out;
  const equipment = new Map(list.map((x) => [x.id, x.equipment]));
  try {
    const rows = await db.getAllAsync<{ id: number; is_custom: number; uuid: string | null; external_id: string | null }>(
      `SELECT id, is_custom, uuid, external_id FROM exercises WHERE id IN (${ph(ids.length)})`,
      ...ids,
    );
    // Lazy: the store pulls in RN modules the integration runner lacks.
    const [{ exerciseRefKeyFromRow }, { useSettings }] = await Promise.all([
      import('@/sync/exercise-ref'),
      import('@/store/settings-store'),
    ]);
    const st = useSettings.getState();
    const byId = new Map(rows.map((r) => [r.id, r]));
    for (const id of ids) {
      const row = byId.get(id);
      const load = resolveDumbbellLoad(equipment.get(id), st.exerciseDumbbellLoads, row ? exerciseRefKeyFromRow(id, row) : null, st.dumbbellLoadDefault);
      if (load) out.set(id, load);
    }
  } catch {
    for (const id of ids) {
      const load = resolveDumbbellLoad(equipment.get(id), undefined, null, undefined);
      if (load) out.set(id, load);
    }
  }
  return out;
}

async function candidates(db: Db, ids?: number[]): Promise<ExerciseCandidate[]> {
  const where = ids ? `AND id IN (${ph(ids.length)})` : '';
  if (ids && !ids.length) return [];
  const rows = await db.getAllAsync<{ id: number; name: string; primary_muscle: string; equipment: string; is_custom: number }>(
    `SELECT id, name, primary_muscle, equipment, is_custom FROM exercises WHERE deleted_at IS NULL ${where} ORDER BY is_custom DESC, id`,
    ...(ids ?? []),
  );
  const idList = rows.map((r) => r.id);
  const aliases = new Map<number, string[]>();
  if (idList.length) {
    const a = await db.getAllAsync<{ exercise_id: number; alias: string }>(
      ids ? `SELECT exercise_id, alias FROM exercise_aliases WHERE exercise_id IN (${ph(idList.length)})` : 'SELECT exercise_id, alias FROM exercise_aliases',
      ...(ids ? idList : []),
    );
    for (const r of a) aliases.set(r.exercise_id, [...(aliases.get(r.exercise_id) ?? []), r.alias]);
  }
  const secondary = ids ? await secondaryFor(db, idList) : new Map<number, string[]>();
  for (const r of rows) if (r.is_custom) customIds.add(r.id);
  return rows.map((r) => ({
    ref: { refType: 'custom', userExerciseId: String(r.id) },
    name: r.name,
    aliases: aliases.get(r.id) ?? [],
    primaryMuscle: r.primary_muscle,
    secondaryMuscles: secondary.get(r.id) ?? [],
    equipment: r.equipment,
  }));
}

/** The synced autonomy pref, from the persisted settings row (no store import: tools run outside React too). */
async function currentAutonomy(db: Db): Promise<string> {
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM kv WHERE key = ?', STORAGE_KEYS.settings);
  try {
    const v = row ? (JSON.parse(row.value) as { state?: { progressionAutonomy?: unknown } }).state?.progressionAutonomy : null;
    return isProgressionAutonomy(v) ? v : DEFAULT_PROGRESSION_AUTONOMY;
  } catch {
    return DEFAULT_PROGRESSION_AUTONOMY;
  }
}

/**
 * Today's pick (contracts/plans/next-workout), from the same queries as Home's
 * "Today" card, so Ask says what Home shows.
 */
async function nextWorkout(now: number) {
  // Loaded on use: these modules pull in sync and kv, which read-tools doesn't otherwise need.
  const [{ getTodayProgramSlot }, { getSuggestedTemplate, getTemplate }] = await Promise.all([
    import('@/db/queries/programs'),
    import('@/db/queries/templates'),
  ]);
  const slot = await getTodayProgramSlot(now);
  const program = slot ? { name: slot.program.name, week: slot.week, day: slot.day, finished: slot.finished || undefined } : null;
  if (slot?.isRestDay) return shapeNextWorkout({ source: 'program', program, restDay: true, routineId: null }, null);
  const fromSlot = slot?.workout?.templateId ? await getTemplate(slot.workout.templateId) : null;
  const tpl = fromSlot ?? (await getSuggestedTemplate());
  return shapeNextWorkout(
    { source: slot && !slot.finished ? 'program' : 'suggested', program, restDay: false, routineId: tpl?.id ?? null },
    tpl ? { id: tpl.id, name: tpl.name } : null,
  );
}

const HANDLERS: Record<string, (db: Db, args: Args) => Promise<unknown>> = {
  async get_profile(db) {
    const unit = await unitOf(db);
    const p = await db.getFirstAsync<{
      name: string;
      goal: string;
      experience_level: string;
      bodyweight: number | null;
      handle: string | null;
      bio: string | null;
      account_visibility: string | null;
      visibility: string | null;
    }>(
      'SELECT name, goal, experience_level, bodyweight, handle, bio, account_visibility, visibility FROM user_profile WHERE deleted_at IS NULL ORDER BY id LIMIT 1',
    );
    const bw = await db.getFirstAsync<{ weight: number; unit: string; recorded_at: number }>(
      'SELECT weight, unit, recorded_at FROM bodyweight_entries WHERE deleted_at IS NULL ORDER BY recorded_at DESC LIMIT 1',
    );
    const bwKg = bw ? (bw.unit === 'lb' ? bw.weight * 0.45359237 : bw.weight) : (p?.bodyweight ?? null);
    return {
      name: p?.name || null,
      goal: p?.goal ?? null,
      experience_level: p?.experience_level ?? null,
      unit: unitLabel(unit),
      bodyweight: bwKg ? toUnit(bwKg, unit) : null,
      bodyweight_recorded_at: bw ? iso(bw.recorded_at) : null,
      ...shapeProfileIdentity(p ?? null),
    };
  },

  async list_programs(db) {
    // Same shape as incline-mcp: the user's own programs; direct SQL so this
    // module doesn't pull in the programs module (sync, kv) at load.
    const programs = await db.getAllAsync<{ id: number; name: string; description: string; weeks: number; goal: string | null; body_goal: string | null; key_lifts: string; steps_goal: number | null }>(
      'SELECT id, name, description, weeks, goal, body_goal, key_lifts, steps_goal FROM programs WHERE deleted_at IS NULL AND is_custom = 1 ORDER BY updated_at DESC LIMIT 30',
    );
    if (!programs.length) return shapeProgramList([], 0);
    const slots = await db.getAllAsync<{ program_id: number; template_id: number | null; week: number; day: number; sort_order: number }>(
      `SELECT program_id, template_id, week, day, sort_order FROM program_workouts
       WHERE deleted_at IS NULL AND program_id IN (${ph(programs.length)})`,
      ...programs.map((p) => p.id),
    );
    const tplIds = [...new Set(slots.flatMap((s) => (s.template_id ? [s.template_id] : [])))];
    const names = new Map<number, string>();
    if (tplIds.length) {
      const rows = await db.getAllAsync<{ id: number; name: string }>(
        `SELECT id, name FROM workout_templates WHERE deleted_at IS NULL AND id IN (${ph(tplIds.length)})`,
        ...tplIds,
      );
      for (const r of rows) names.set(r.id, r.name);
    }
    const kv = await db.getFirstAsync<{ value: string }>('SELECT value FROM kv WHERE key = ?', 'active_program');
    let active: { programId: number; startedAt: number } | null = null;
    try {
      const v = kv ? (JSON.parse(kv.value) as { programId?: unknown; startedAt?: unknown }) : null;
      if (v && typeof v.programId === 'number' && typeof v.startedAt === 'number') active = { programId: v.programId, startedAt: v.startedAt };
    } catch {
      active = null;
    }
    // Local calendar days, the same anchor the app's own week rule uses.
    const localDay = (ms: number) => {
      const d = new Date(ms);
      return dayNumberOf(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
    };
    // The active plan's overview, same query as the plan screen (loaded lazily).
    let overview: Awaited<ReturnType<typeof import('@/db/queries/programs').getActivePlanOverview>> = null;
    if (active && programs.some((p) => p.id === active?.programId)) {
      try {
        const { getActivePlanOverview } = await import('@/db/queries/programs');
        overview = await getActivePlanOverview();
      } catch {
        overview = null;
      }
    }
    return shapeProgramList(
      programs.map((p) => ({
        id: String(p.id),
        name: p.name,
        description: p.description,
        weeks: p.weeks,
        activeSinceDay: active?.programId === p.id ? localDay(active.startedAt) : null,
        slots: slots
          .filter((s) => s.program_id === p.id && s.template_id !== null && names.has(s.template_id))
          .map((s) => ({ week: s.week, day: s.day, sortOrder: s.sort_order, name: names.get(s.template_id!)! })),
        overview: overview && overview.programId === p.id ? overview : null,
        goal: isPlanGoal(p.goal) ? p.goal : null,
        bodyGoal: isBodyGoal(p.body_goal) ? p.body_goal : null,
        keyLifts: overview && overview.programId === p.id ? overview.keyLifts : sanitizeKeyLifts(p.key_lifts),
        stepsGoal: p.steps_goal,
        bodyTrend: overview && overview.programId === p.id ? overview.bodyTrend : null,
      })),
      localDay(Date.now()),
    );
  },

  async get_plan_report() {
    // Same query and contract as the plan screen (loaded lazily, like list_programs).
    const [{ getActivePlanReport, getActivePlanOverview }, { getProgressionReview }, { getTodayReadiness }] = await Promise.all([
      import('@/db/queries/programs'),
      import('@/db/queries/progression-read'),
      import('@/coaching/readiness-store'),
    ]);
    const [report, overview, review, readiness] = await Promise.all([
      getActivePlanReport(),
      getActivePlanOverview(),
      getProgressionReview().catch(() => null),
      getTodayReadiness().catch(() => null),
    ]);
    if (!report || !overview) return { active: false, report: null, note: 'No active plan. Start one from Plans to get a report.' };
    const suggestions = planSuggestions({
      overview,
      adjust: overview.adjustments,
      stalls: (review?.findings ?? []).filter((f) => f.status === 'open').map((f) => ({ name: f.name, cause: f.cause })),
      readiness,
    });
    return {
      active: true,
      report: shapePlanReport(report),
      next_plan: shapeNextPlanOffer(nextPlanOffer(report)),
      suggestions: shapeSuggestions(suggestions),
      stall_context: overview.started && !overview.finished ? stallContext(overview.phase, overview.week, overview.phases) : null,
    };
  },

  async list_routines(db, args) {
    const tpl = await db.getAllAsync<{ id: number; name: string; description: string; estimated_minutes: number }>(
      `SELECT id, name, description, estimated_minutes FROM workout_templates
       WHERE deleted_at IS NULL AND is_custom = 1 ORDER BY updated_at DESC LIMIT ?`,
      argLimit(args, 30),
    );
    const counts = new Map<number, number>();
    if (tpl.length) {
      const rows = await db.getAllAsync<{ template_id: number; n: number }>(
        `SELECT template_id, COUNT(*) AS n FROM template_exercises WHERE deleted_at IS NULL AND template_id IN (${ph(tpl.length)}) GROUP BY template_id`,
        ...tpl.map((t) => t.id),
      );
      for (const r of rows) counts.set(r.template_id, r.n);
    }
    return {
      routines: tpl.map((t) => ({
        id: String(t.id),
        name: t.name,
        description: t.description || undefined,
        exercises: counts.get(t.id) ?? 0,
        estimated_minutes: t.estimated_minutes,
      })),
      note: "Only the user's own routines; built-in templates are not listed.",
    };
  },

  async get_routine(db, args) {
    const id = idArg(args, 'routine_id');
    if (id === null) throw new ToolInputError('routine_id is required');
    const tpl = await db.getFirstAsync<{ id: number; name: string; description: string; estimated_minutes: number }>(
      'SELECT id, name, description, estimated_minutes FROM workout_templates WHERE id = ? AND deleted_at IS NULL',
      id,
    );
    if (!tpl) throw new ToolInputError('routine not found');
    const rows = await db.getAllAsync<{ name: string; target_sets: number; target_reps_min: number; target_reps_max: number; rest_seconds: number; notes: string; warmup_sets: number | null }>(
      `SELECT e.name, t.target_sets, t.target_reps_min, t.target_reps_max, t.rest_seconds, t.notes, t.warmup_sets
       FROM template_exercises t JOIN exercises e ON e.id = t.exercise_id
       WHERE t.template_id = ? AND t.deleted_at IS NULL ORDER BY t.sort_order`,
      id,
    );
    return {
      id: String(tpl.id),
      name: tpl.name,
      description: tpl.description,
      estimated_minutes: tpl.estimated_minutes,
      exercises: rows.map((r) => ({
        exercise: r.name,
        // Same shape as MCP get_routine: warm-ups omitted when none.
        warmup_sets: r.warmup_sets || undefined,
        sets: r.target_sets,
        reps: r.target_reps_min === r.target_reps_max ? `${r.target_reps_min}` : `${r.target_reps_min}-${r.target_reps_max}`,
        rest_seconds: r.rest_seconds,
        notes: r.notes || undefined,
      })),
    };
  },

  async list_workouts(db, args) {
    const unit = await unitOf(db);
    const since = argText(args, 'since', 40);
    const sinceMs = since && !Number.isNaN(Date.parse(since)) ? Date.parse(since) : null;
    const logs = await db.getAllAsync<{ id: number; name: string; started_at: number; duration_seconds: number; total_volume: number }>(
      `SELECT id, name, started_at, duration_seconds, total_volume FROM workout_logs
       WHERE deleted_at IS NULL ${sinceMs !== null ? 'AND started_at >= ?' : ''} ORDER BY started_at DESC LIMIT ?`,
      ...(sinceMs !== null ? [sinceMs] : []),
      argLimit(args, 10),
    );
    const counts = new Map<number, number>();
    if (logs.length) {
      const rows = await db.getAllAsync<{ workout_log_id: number; n: number }>(
        `SELECT workout_log_id, COUNT(*) AS n FROM set_entries WHERE completed = 1 AND deleted_at IS NULL
         AND workout_log_id IN (${ph(logs.length)}) GROUP BY workout_log_id`,
        ...logs.map((l) => l.id),
      );
      for (const r of rows) counts.set(r.workout_log_id, r.n);
    }
    return shapeWorkoutList(
      logs.map((l) => ({
        id: String(l.id),
        name: l.name,
        startedAt: iso(l.started_at),
        durationSeconds: l.duration_seconds ?? 0,
        volumeKg: l.total_volume ?? 0,
        completedSets: counts.get(l.id) ?? 0,
      })),
      unit,
    );
  },

  async get_workout(db, args) {
    const id = idArg(args, 'workout_id');
    if (id === null) throw new ToolInputError('workout_id is required');
    const unit = await unitOf(db);
    const log = await db.getFirstAsync<{ id: number; name: string; started_at: number; duration_seconds: number; total_volume: number; notes: string }>(
      'SELECT id, name, started_at, duration_seconds, total_volume, notes FROM workout_logs WHERE id = ? AND deleted_at IS NULL',
      id,
    );
    if (!log) throw new ToolInputError('workout not found');
    const sets = await db.getAllAsync<{
      exercise_id: number;
      name: string;
      equipment: string | null;
      weight: number;
      reps: number;
      completed: number;
      set_type: string | null;
      rep_quality: string | null;
    }>(
      `SELECT s.exercise_id, e.name, e.equipment, s.weight, s.reps, s.completed, s.set_type, s.rep_quality
       FROM set_entries s JOIN exercises e ON e.id = s.exercise_id
       WHERE s.workout_log_id = ? AND s.deleted_at IS NULL ORDER BY s.created_at, s.set_index`,
      id,
    );
    const equipment = new Map(sets.map((s) => [String(s.exercise_id), s.equipment ?? '']));
    const loads = await dumbbellLoadsFor(db, [...equipment].map(([k, eq]) => ({ id: Number(k), equipment: eq })));
    return shapeWorkoutDetail(
      {
        id: String(log.id),
        name: log.name,
        startedAt: iso(log.started_at),
        durationSeconds: log.duration_seconds,
        volumeKg: log.total_volume,
        notes: log.notes,
      },
      sets.map((s) => ({
        exerciseKey: String(s.exercise_id),
        exercise: s.name,
        weightKg: s.weight,
        reps: s.reps,
        completed: s.completed === 1,
        setType: s.set_type,
        repQuality: s.rep_quality,
      })),
      unit,
      (key) => loads.get(Number(key)) ?? null,
    );
  },

  async get_exercise_history(db, args) {
    const query = argText(args, 'exercise', 80);
    if (!query) throw new ToolInputError('exercise is required');
    const unit = await unitOf(db);
    const sets = await recentSets(db);
    const logged = await candidates(db, [...new Set(sets.map((s) => Number(s.exerciseKey)))]);
    const hit = matchExercise(query, logged);
    if (!hit) {
      throw new ToolInputError(
        `No logged sets match "${query}". Logged exercises include: ${logged.slice(0, 15).map((c) => c.name).join(', ') || 'none'}.`,
      );
    }
    const key = hit.ref.refType === 'custom' ? hit.ref.userExerciseId : '';
    const load = await dumbbellLoadFor(db, Number(key), hit.equipment);
    return shapeExerciseHistory(hit.name, sets.filter((s) => s.exerciseKey === key), unit, argLimit(args, 10), load);
  },

  async get_personal_records(db, args) {
    return shapePersonalRecords(await recentSets(db), await unitOf(db), argLimit(args, 20));
  },

  async get_training_summary(db, args) {
    const weeks = clampWeeks(args.weeks);
    const now = Date.now();
    const [sets, next] = await Promise.all([recentSets(db, now - weeks * 7 * 86_400_000), nextWorkout(now).catch(() => null)]);
    return { ...shapeTrainingSummary(sets, weeks, now), next_workout: next ?? undefined };
  },

  async get_progression_review(db) {
    const inp = await loadProgressionInputs(db);
    return shapeProgressionReview(inp.sets, {
      unit: inp.unit,
      experience: inp.experience,
      decisions: inp.decisions,
      now: Date.now(),
      lastDeloadAt: inp.lastDeloadAt,
      autonomy: await currentAutonomy(db),
    });
  },

  async get_memory() {
    // Lazy: the memory module pulls in the write path, which read tools never need at load.
    const { listMemoryFacts } = await import('@/db/queries/memory');
    return shapeMemory(await listMemoryFacts(), Date.now());
  },

  async get_changelog(_db, args) {
    return shapeChangelog(argDays(args), Date.now());
  },

  async get_help(_db, args) {
    const question = argText(args, 'question', 200);
    if (!question) throw new ToolInputError('question is required');
    return shapeHelp(question);
  },

  async search_exercises(db, args) {
    const query = argText(args, 'query', 80);
    if (!query) throw new ToolInputError('query is required');
    const equipment = argText(args, 'equipment', 30)?.toLowerCase();
    let list = await candidates(db);
    if (equipment) list = list.filter((c) => c.equipment.toLowerCase() === equipment);
    // Same ranker and vocabulary as the exercise picker, web and MCP.
    const hits = rankSearch(query, list, (c) => ({
      name: c.name,
      aliases: c.aliases,
      muscles: [c.primaryMuscle, ...c.secondaryMuscles],
      equipment: c.equipment,
      externalId: candidateExternalId(c),
    }))
      .slice(0, argLimit(args, 15))
      .map((r) => r.item);
    const secondary = await secondaryFor(db, hits.map((h) => Number(h.ref.refType === 'custom' ? h.ref.userExerciseId : NaN)));
    return {
      exercises: hits.map((c) => ({
        name: c.name,
        primary_muscle: c.primaryMuscle,
        secondary_muscles: secondary.get(Number(c.ref.refType === 'custom' ? c.ref.userExerciseId : NaN)) ?? [],
        equipment: c.equipment,
        source: customIds.has(Number(c.ref.refType === 'custom' ? c.ref.userExerciseId : NaN)) ? 'custom' : 'bundled',
      })),
    };
  },
};

/** Recent completed sets and the user's unit, for rules that read the same data as the tools (Ask's idle brief). */
export async function readRecentSets(open: () => Promise<Db> = openDatabase): Promise<{ sets: NormSet[]; unit: Unit }> {
  const db = await open();
  const [sets, unit] = await Promise.all([recentSets(db), unitOf(db)]);
  return { sets, unit };
}

export interface DeviceTool {
  spec: ToolSpec;
  run(args: Json, ctx: { signal?: AbortSignal }): Promise<Json>;
  /** Propose tools: the card for a successful result. */
  toPart?(result: Json): import('@/contracts/ai/chat').ChatPart | null;
}

/** The chat read tools bound to device SQLite. Unknown args → a readable error the model can repair. */
export function deviceReadTools(open: () => Promise<Db> = openDatabase): DeviceTool[] {
  return CHAT_READ_TOOLS.filter((spec) => HANDLERS[spec.name]).map((spec) => ({
    spec,
    async run(args) {
      const a = args && typeof args === 'object' && !Array.isArray(args) ? (args as Args) : {};
      const out = await HANDLERS[spec.name]!(await open(), a);
      // Drop `undefined` fields so the result is plain JSON.
      return JSON.parse(JSON.stringify(out)) as Json;
    },
  }));
}
