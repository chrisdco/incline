import { revalidatePath } from "next/cache";
import { cache } from "react";

import { supabaseForUser } from "./supabase";
import { toDisplayWeight, weekStart } from "./format";
import { prefilterTerms, rankSearch, recencyBonus } from "./exercise-search";
import { gymAliasMatches, twinOf } from "../../../src/contracts/catalog/same-lift";
import { SEED_EXERCISES } from "../../../src/contracts/catalog/seed-exercises";
import { typicalDuration } from "../../../src/contracts/templates/last-done";
import { catalogMuscle, seedIdFromExternal } from "../../../src/contracts/mcp/tools";
import { fractionalSets, planOverview, planWeekWindow, type PlanOverview } from "../../../src/contracts/plans/plan-overview";
import { keyLiftProgress, normalizeLiftKey, sanitizeKeyLifts, type KeyLiftProgress, type LiftPoint } from "../../../src/contracts/plans/plan-goal";
import { bodyTrend, type BodyTrend } from "../../../src/contracts/plans/arcs";
import { planReport, type PlanReport } from "../../../src/contracts/plans/plan-report";
import { planSuggestions, type PlanSuggestion } from "../../../src/contracts/plans/plan-adapt";
import { getProgression } from "./progression";
import { planProgress } from "../../../src/contracts/plans/plan-progress";
import { sanitizeAdjustments, startDayOfRow, type PlanAdjustments } from "../../../src/contracts/plans/plan-shift";
import { localToday, zoneOffsetMs } from "./viewer-day";
import type { BodyGoal } from "../../../src/contracts/plans/plan-goal";

const SEED_BY_ID = new Map(SEED_EXERCISES.map((row) => [row[0], row]));
import type {
  BodyweightRow,
  CatalogExerciseRow,
  CustomExerciseRow,
  MeasurementRow,
  ProfileRow,
  ProgramRow,
  ProgramSlotRow,
  ResolvedExercise,
  RoutineExerciseRow,
  RoutineRow,
  SetEntryRow,
  WorkoutLogRow,
} from "./types";
import { DEFAULT_MASCOT, isMascotPref, type MascotPref } from "../../../src/contracts/visual/mascot";
import { weekStreak, weeklyBuckets } from "../../../src/contracts/social/profile";

const NOT_DELETED = "deleted_at.is.null";

async function authed() {
  return supabaseForUser();
}

/** Cached per request: several sections of a page read it. */
export const getProfile = cache(async function getProfile(): Promise<ProfileRow | null> {
  const { supabase, userId } = await authed();
  const { data } = await supabase
    .from("profiles")
    .select("*")
    .eq("user_id", userId)
    .is("deleted_at", null)
    .maybeSingle();
  return (data as ProfileRow | null) ?? null;
});

export async function updateProfileAction(formData: FormData): Promise<void> {
  "use server";
  const { supabase, userId } = await authed();
  const name = String(formData.get("name") ?? "").trim().slice(0, 120);
  const goal = String(formData.get("goal") ?? "build_muscle");
  const unit = String(formData.get("unit") ?? "metric");
  if (!name) throw new Error("Name is required");
  if (!["build_muscle", "gain_strength", "lose_fat", "improve_endurance"].includes(goal)) {
    throw new Error("Invalid goal");
  }
  if (unit !== "metric" && unit !== "imperial") throw new Error("Invalid unit");
  const { error } = await supabase
    .from("profiles")
    .update({ name, goal, unit, updated_at: new Date().toISOString() })
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  revalidatePath("/settings");
  revalidatePath("/");
}

/** Batch-resolve set/routine refs to display names (one query per origin). */
export async function resolveExercises(
  refs: { ref_type: string; catalog_external_id: string | null; user_exercise_id: string | null }[],
): Promise<Map<string, ResolvedExercise>> {
  const { supabase, userId } = await authed();
  const out = new Map<string, ResolvedExercise>();
  const allCatalogIds = [...new Set(refs.filter((r) => r.ref_type === "catalog" && r.catalog_external_id).map((r) => r.catalog_external_id as string))];
  // Bundled exercises (`seed:N`, early builds `seed_N`) live in the app, not
  // the server catalog: resolve them from the shared contract.
  for (const id of allCatalogIds) {
    const seed = SEED_BY_ID.get(seedIdFromExternal(id) ?? -1);
    if (!seed) continue;
    const [, name, primary, secondary, equipment] = seed;
    out.set(`catalog:${id}`, { key: `catalog:${id}`, name, muscle: primary, secondary, equipment, custom: false });
  }
  const catalogIds = allCatalogIds.filter((id) => seedIdFromExternal(id) === null);
  const customIds = [...new Set(refs.filter((r) => r.ref_type === "custom" && r.user_exercise_id).map((r) => r.user_exercise_id as string))];
  const [catalogRes, customRes] = await Promise.all([
    catalogIds.length > 0
      ? supabase.from("exercises").select("*").in("external_id", catalogIds)
      : Promise.resolve({ data: [] as CatalogExerciseRow[] }),
    customIds.length > 0
      ? supabase.from("user_exercises").select("*").in("id", customIds).eq("user_id", userId).is("deleted_at", null)
      : Promise.resolve({ data: [] as CustomExerciseRow[] }),
  ]);
  const { data: catalogData } = catalogRes;
  for (const row of ((catalogData ?? []) as CatalogExerciseRow[])) {
    out.set(`catalog:${row.external_id}`, {
      key: `catalog:${row.external_id}`,
      name: row.name,
      muscle: row.target_muscle,
      secondary: row.secondary_muscles ?? [],
      equipment: row.equipment,
      custom: false,
    });
  }
  const { data: customData } = customRes;
  for (const row of ((customData ?? []) as CustomExerciseRow[])) {
    out.set(`custom:${row.id}`, {
      key: `custom:${row.id}`,
      name: row.name,
      muscle: row.primary_muscle,
      secondary: [],
      equipment: row.equipment,
      custom: true,
    });
  }
  return out;
}

export interface DashboardData {
  profile: ProfileRow | null;
  totalSessions: number;
  totalVolume: number;
  weekSessions: number;
  weekVolume: number;
  streakWeeks: number;
  lastWorkout: WorkoutLogRow | null;
  recent: WorkoutLogRow[];
  /** Per-log working volume in display units (warm-ups excluded, mobile parity). */
  workingVolumeByLog: Record<string, number>;
  /** Rolling windows (last 7 days vs the 7 before), so the comparison is fair on any weekday. */
  last7: WindowTotals;
  prev7: WindowTotals;
  /** Finished sessions in the last 30 days (Progress summary, same span as the app's default). */
  last30Sessions: number;
  /** Volume per day, Monday first: this week (null for days still to come) and last week. */
  weekByDay: { current: (number | null)[]; previous: number[] };
  /** Workouts per day, Monday first, for the same two weeks. */
  weekSessionsByDay: { current: number[]; previous: number[] };
}

export interface WindowTotals {
  sessions: number;
  volume: number;
  minutes: number;
  /** Running volume total at the end of each of the window's 7 days, oldest first. */
  cumulative: number[];
}

/**
 * Working-set predicate mirroring mobile ghost math (NULL set_type =
 * legacy rows synced before the column existed = working).
 */
export function isWorkingSetRow(s: {
  set_type: string | null;
  weight: number;
  reps: number;
  completed: boolean;
}): boolean {
  return s.completed && (s.set_type ?? "working") === "working" && s.weight > 0 && s.reps > 0;
}

/**
 * Per-log working volume in display units. One bounded sets query for exact
 * log ids (explicit 20k cap; logs beyond it keep 0 and callers fall back to
 * stored totals rather than showing a wrong number — see getDashboard).
 */
export async function getWorkingVolumesForLogs(
  logIds: string[],
  unitByLog: Map<string, string>,
  displayUnit: string,
): Promise<Map<string, number>> {
  const out = new Map(logIds.map((id) => [id, 0]));
  if (logIds.length === 0) return out;
  const { supabase, userId } = await authed();
  const { data } = await supabase
    .from("set_entries")
    .select("workout_log_id,weight,reps,completed,set_type")
    .in("workout_log_id", logIds)
    .eq("user_id", userId)
    .is("deleted_at", null)
    .eq("completed", true)
    .limit(20000);
  for (const s of (data ?? []) as {
    workout_log_id: string;
    weight: number;
    reps: number;
    completed: boolean;
    set_type: string | null;
  }[]) {
    if (!isWorkingSetRow(s)) continue;
    const unit = unitByLog.get(s.workout_log_id) ?? displayUnit;
    out.set(s.workout_log_id, (out.get(s.workout_log_id) ?? 0) + toDisplayWeight(s.weight * s.reps, unit, displayUnit));
  }
  return out;
}

export async function getDashboard(): Promise<DashboardData> {
  const { supabase, userId } = await authed();
  const [profile, logsRes] = await Promise.all([
    getProfile(),
    supabase
      .from("workout_logs")
      .select("id,name,started_at,ended_at,duration_seconds,total_volume,unit,notes,template_id,user_id")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .not("ended_at", "is", null)
      .order("started_at", { ascending: false })
      .limit(400),
  ]);
  const logs = (logsRes.data ?? []) as (WorkoutLogRow & { unit: string })[];
  const displayUnit = profile?.unit ?? "metric";
  const unitByLog = new Map(logs.map((l) => [l.id, l.unit]));
  const workingByLog = await getWorkingVolumesForLogs(
    logs.map((l) => l.id),
    unitByLog,
    displayUnit,
  );
  // Working volumes only (mobile parity); stored totals stay full-fidelity.
  const vol = (l: { id: string; total_volume: number; unit: string }) =>
    workingByLog.get(l.id) ?? toDisplayWeight(l.total_volume ?? 0, l.unit, displayUnit);
  const totalSessions = logs.length;
  const totalVolume = logs.reduce((a, l) => a + vol(l), 0);
  const ws = weekStart().getTime();
  const thisWeek = logs.filter((l) => new Date(l.started_at).getTime() >= ws);
  // Consecutive Monday-weeks with at least one session.
  let streakWeeks = 0;
  const cursor = new Date(ws);
  const weeks = new Set(
    logs.map((l) => {
      const d = new Date(l.started_at);
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      return d.getTime();
    }),
  );
  for (;;) {
    if (weeks.has(cursor.getTime())) {
      streakWeeks += 1;
      cursor.setDate(cursor.getDate() - 7);
    } else if (streakWeeks === 0) {
      cursor.setDate(cursor.getDate() - 7);
      if (!weeks.has(cursor.getTime())) break;
      streakWeeks += 1;
      cursor.setDate(cursor.getDate() - 7);
    } else break;
    if (streakWeeks > 520) break;
  }
  const DAY = 86_400_000;
  const now = Date.now();
  const windowTotals = (from: number, to: number): WindowTotals => {
    const inWindow = logs.filter((l) => {
      const t = new Date(l.started_at).getTime();
      return t >= from && t < to;
    });
    // Same logs, bucketed by day (no extra query), then summed into a running total.
    const byDay = new Array<number>(7).fill(0);
    for (const l of inWindow) {
      const d = Math.min(6, Math.max(0, Math.floor((new Date(l.started_at).getTime() - from) / DAY)));
      byDay[d] += vol(l);
    }
    let run = 0;
    return {
      sessions: inWindow.length,
      volume: inWindow.reduce((a, l) => a + vol(l), 0),
      minutes: Math.round(inWindow.reduce((a, l) => a + (l.duration_seconds ?? 0), 0) / 60),
      cumulative: byDay.map((v) => (run += v)),
    };
  };
  // This Monday-week and the one before, per day, from the same logs (no extra query).
  const current: (number | null)[] = new Array(7).fill(0);
  const previous: number[] = new Array(7).fill(0);
  const currentCount = new Array<number>(7).fill(0);
  const previousCount = new Array<number>(7).fill(0);
  const prevStart = ws - 7 * DAY;
  for (const l of logs) {
    const t = new Date(l.started_at).getTime();
    if (t < prevStart) continue;
    const d = Math.min(6, Math.floor((t - (t >= ws ? ws : prevStart)) / DAY));
    (t >= ws ? currentCount : previousCount)[d] += 1;
    if (t >= ws) current[d] = (current[d] ?? 0) + vol(l);
    else previous[d] += vol(l);
  }
  const todayIndex = Math.min(6, Math.floor((now - ws) / DAY));
  for (let d = todayIndex + 1; d < 7; d++) current[d] = null;
  return {
    profile,
    totalSessions,
    totalVolume,
    last7: windowTotals(now - 7 * DAY, now + DAY),
    prev7: windowTotals(now - 14 * DAY, now - 7 * DAY),
    last30Sessions: logs.filter((l) => new Date(l.started_at).getTime() >= now - 30 * DAY).length,
    weekByDay: { current, previous },
    weekSessionsByDay: { current: currentCount, previous: previousCount },
    weekSessions: thisWeek.length,
    weekVolume: thisWeek.reduce((a, l) => a + vol(l), 0),
    streakWeeks,
    lastWorkout: logs[0] ?? null,
    recent: logs.slice(0, 5),
    workingVolumeByLog: Object.fromEntries(workingByLog),
  };
}

/**
 * Page of finished workouts, newest first. PostgREST .range() is inclusive on
 * both ends, so fetching pageSize+1 rows is the *only* +1 in this path —
 * callers must not add their own.
 */
export async function getWorkouts(pageSize = 20, offset = 0): Promise<{ logs: WorkoutLogRow[]; hasMore: boolean }> {
  const { supabase, userId } = await authed();
  const { data } = await supabase
    .from("workout_logs")
    .select("id,name,started_at,ended_at,duration_seconds,total_volume,unit,notes,template_id,user_id")
    .eq("user_id", userId)
    .is("deleted_at", null)
    .not("ended_at", "is", null)
    .order("started_at", { ascending: false })
    .range(offset, offset + pageSize);
  const logs = (data ?? []) as WorkoutLogRow[];
  return { logs: logs.slice(0, pageSize), hasMore: logs.length > pageSize };
}

export async function getWorkout(id: string): Promise<{ log: WorkoutLogRow; sets: SetEntryRow[]; names: Map<string, ResolvedExercise> } | null> {
  const { supabase, userId } = await authed();
  const [logRes, setsRes] = await Promise.all([
    supabase
      .from("workout_logs")
      .select("*")
      .eq("id", id)
      .eq("user_id", userId)
      .is("deleted_at", null)
      .maybeSingle(),
    supabase
      .from("set_entries")
      .select("*")
      .eq("workout_log_id", id)
      .eq("user_id", userId)
      .is("deleted_at", null)
      .order("set_index", { ascending: true }),
  ]);
  const log = logRes.data;
  if (!log) return null;
  const setRows = (setsRes.data ?? []) as SetEntryRow[];
  const names = await resolveExercises(setRows);
  return { log: log as WorkoutLogRow, sets: setRows, names };
}

export interface RoutineFacts {
  /** Usual minutes from the last five workouts; null until there is one. */
  minutes: number | null;
  /** Start of the last finished workout, ms; null when never done. */
  lastDoneAt: number | null;
}

/** Usual time and last done per routine, from finished workouts newest first (same rule as the app). */
export function routineFacts(logs: readonly { template_id: string | null; started_at: string; duration_seconds: number }[]): Map<string, RoutineFacts> {
  const seconds = new Map<string, number[]>();
  const last = new Map<string, number>();
  for (const l of logs) {
    if (!l.template_id) continue;
    if (!last.has(l.template_id)) last.set(l.template_id, Date.parse(l.started_at));
    const list = seconds.get(l.template_id) ?? [];
    if (list.length < 5 && l.duration_seconds > 0) seconds.set(l.template_id, [...list, l.duration_seconds]);
  }
  return new Map([...last].map(([id, at]) => [id, { lastDoneAt: at, minutes: typicalDuration(seconds.get(id) ?? [])?.minutes ?? null }]));
}

/** App muscle names, as people read them: "Upper back", "Hamstrings". */
export function muscleLabels(muscles: readonly (string | null | undefined)[]): string[] {
  const seen = new Set(muscles.filter((m): m is string => !!m).map((m) => catalogMuscle(m)));
  return [...seen].map((m) => m.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()));
}

export interface RoutineListItem extends RoutineFacts {
  routine: RoutineRow;
  exerciseNames: string[];
  muscles: string[];
}

/** The routines page: what each one trains, how long it takes, when it was last done. Two round trips for any number. */
export async function getRoutineList(): Promise<RoutineListItem[]> {
  const { supabase, userId } = await authed();
  const [routines, exercisesRes, logsRes] = await Promise.all([
    getRoutines(),
    supabase
      .from("user_template_exercises")
      .select("template_id,ref_type,catalog_external_id,user_exercise_id,sort_order")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .order("sort_order")
      .limit(5000),
    supabase
      .from("workout_logs")
      .select("template_id,started_at,duration_seconds")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .not("ended_at", "is", null)
      .not("template_id", "is", null)
      .order("started_at", { ascending: false })
      .limit(1000),
  ]);
  const rows = (exercisesRes.data ?? []) as Pick<RoutineExerciseRow, "template_id" | "ref_type" | "catalog_external_id" | "user_exercise_id">[];
  const names = await resolveExercises(rows);
  const facts = routineFacts((logsRes.data ?? []) as { template_id: string; started_at: string; duration_seconds: number }[]);
  const byRoutine = new Map<string, ResolvedExercise[]>();
  for (const r of rows) {
    const ex = names.get(`${r.ref_type}:${r.ref_type === "catalog" ? r.catalog_external_id : r.user_exercise_id}`);
    if (ex) byRoutine.set(r.template_id, [...(byRoutine.get(r.template_id) ?? []), ex]);
  }
  return routines.map((routine) => {
    const list = byRoutine.get(routine.id) ?? [];
    return {
      routine,
      exerciseNames: list.map((e) => e.name),
      muscles: muscleLabels(list.map((e) => e.muscle)),
      minutes: facts.get(routine.id)?.minutes ?? null,
      lastDoneAt: facts.get(routine.id)?.lastDoneAt ?? null,
    };
  });
}

export async function getRoutines(): Promise<RoutineRow[]> {
  const { supabase, userId } = await authed();
  const { data } = await supabase
    .from("user_templates")
    .select("*")
    .eq("user_id", userId)
    .is("deleted_at", null)
    .order("name");
  return (data ?? []) as RoutineRow[];
}

export async function getRoutine(id: string): Promise<{ routine: RoutineRow; exercises: RoutineExerciseRow[]; names: Map<string, ResolvedExercise> } | null> {
  const { supabase, userId } = await authed();
  const [routineRes, exercisesRes] = await Promise.all([
    supabase
      .from("user_templates")
      .select("*")
      .eq("id", id)
      .eq("user_id", userId)
      .is("deleted_at", null)
      .maybeSingle(),
    supabase
      .from("user_template_exercises")
      .select("*")
      .eq("template_id", id)
      .eq("user_id", userId)
      .is("deleted_at", null)
      .order("sort_order"),
  ]);
  const routine = routineRes.data;
  if (!routine) return null;
  const rows = (exercisesRes.data ?? []) as RoutineExerciseRow[];
  const names = await resolveExercises(rows);
  return { routine: routine as RoutineRow, exercises: rows, names };
}

export async function getPrograms(): Promise<ProgramRow[]> {
  const { supabase, userId } = await authed();
  const { data } = await supabase.from("user_programs").select("*").eq("user_id", userId).is("deleted_at", null).order("name");
  return (data ?? []) as ProgramRow[];
}

/** The program the phone runs (custom only; bundled ones live in the app). */
export async function getActiveProgramId(): Promise<string | null> {
  const { supabase, userId } = await authed();
  const { data } = await supabase.from("user_active_program").select("custom_program_id").eq("user_id", userId).is("deleted_at", null).maybeSingle();
  return (data as { custom_program_id: string | null } | null)?.custom_program_id ?? null;
}

export async function getProgram(id: string): Promise<{ program: ProgramRow; slots: ProgramSlotRow[]; routineNames: Map<string, string> } | null> {
  const { supabase, userId } = await authed();
  const [programRes, slotsRes] = await Promise.all([
    supabase.from("user_programs").select("*").eq("id", id).eq("user_id", userId).is("deleted_at", null).maybeSingle(),
    supabase
      .from("user_program_workouts")
      .select("*")
      .eq("program_id", id)
      .eq("user_id", userId)
      .is("deleted_at", null)
      .order("week")
      .order("day")
      .order("sort_order"),
  ]);
  const program = programRes.data;
  if (!program) return null;
  const slotRows = (slotsRes.data ?? []) as ProgramSlotRow[];
  const routineIds = [...new Set(slotRows.filter((s) => s.user_template_id).map((s) => s.user_template_id as string))];
  const routineNames = new Map<string, string>();
  if (routineIds.length > 0) {
    const { data: routines } = await supabase.from("user_templates").select("id,name").in("id", routineIds).eq("user_id", userId);
    for (const r of (routines ?? []) as { id: string; name: string }[]) routineNames.set(r.id, r.name);
  }
  return { program: program as ProgramRow, slots: slotRows, routineNames };
}

/** What a search result row carries: light, no instructions or media. */
export type CatalogSearchRow = Pick<CatalogExerciseRow, "external_id" | "name" | "target_muscle" | "secondary_muscles" | "equipment" | "category" | "body_part">;
const CATALOG_SEARCH_COLUMNS = "external_id,name,target_muscle,secondary_muscles,equipment,category,body_part";

/**
 * Exercise search, ranked by the shared contract (src/contracts/search), so
 * the app, web, MCP and Ask agree. Prefilter ORs the query and its vocabulary
 * ("abs" also looks for "core") over name, muscle and equipment; a query that
 * matches nothing (all typos) falls back to the whole light catalog so the
 * fuzzy ranker still gets its chance.
 */
export async function searchExercises(query: string, muscle: string): Promise<{ catalog: CatalogSearchRow[]; custom: CustomExerciseRow[] }> {
  const { supabase, userId } = await authed();
  const terms = prefilterTerms(query);
  async function fetchCandidates(prefilter: boolean) {
    let catalogQuery = supabase.from("exercises").select(CATALOG_SEARCH_COLUMNS).order("name").limit(prefilter ? 1000 : 2000);
    let customQuery = supabase.from("user_exercises").select("*").eq("user_id", userId).is("deleted_at", null).order("name").limit(500);
    if (prefilter && terms.length > 0) {
      const aliasIds = gymAliasMatches(query);
      catalogQuery = catalogQuery.or(
        [
          ...terms.flatMap((t) => [`name.ilike.%${t}%`, `target_muscle.ilike.%${t}%`, `equipment.ilike.%${t}%`]),
          ...(aliasIds.length ? [`external_id.in.(${aliasIds.map((id) => `"${id}"`).join(",")})`] : []),
        ].join(","),
      );
      customQuery = customQuery.or(terms.flatMap((t) => [`name.ilike.%${t}%`, `primary_muscle.ilike.%${t}%`, `equipment.ilike.%${t}%`]).join(","));
    }
    if (muscle) {
      catalogQuery = catalogQuery.eq("target_muscle", muscle);
      customQuery = customQuery.eq("primary_muscle", muscle);
    }
    const [catalogRes, customRes] = await Promise.all([catalogQuery, customQuery]);
    return {
      catalog: (catalogRes.data ?? []) as CatalogSearchRow[],
      custom: (customRes.data ?? []) as CustomExerciseRow[],
    };
  }
  async function fetchRecency(): Promise<Map<string, number>> {
    if (terms.length === 0) return new Map();
    const { data: sets } = await supabase
      .from("set_entries")
      .select("ref_type,catalog_external_id,user_exercise_id,created_at")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .eq("completed", true)
      .order("created_at", { ascending: false })
      .limit(500);
    const order = new Map<string, number>();
    for (const s of (sets ?? []) as { ref_type: string; catalog_external_id: string | null; user_exercise_id: string | null }[]) {
      const key = `${s.ref_type}:${s.ref_type === "catalog" ? s.catalog_external_id : s.user_exercise_id}`;
      if (!order.has(key)) order.set(key, order.size);
    }
    return order;
  }
  const [prefiltered, recency] = await Promise.all([fetchCandidates(true), fetchRecency()]);
  let candidates = prefiltered;
  if (terms.length === 0) return candidates;
  if (candidates.catalog.length === 0 && candidates.custom.length === 0) candidates = await fetchCandidates(false);

  const boost = (key: string) => recencyBonus(recency.get(key) ?? -1);
  return {
    catalog: rankSearch(
      query,
      candidates.catalog,
      (ex) => ({ name: ex.name, muscles: [ex.target_muscle, ...(ex.secondary_muscles ?? [])], equipment: ex.equipment, kind: ex.category, externalId: ex.external_id }),
      (ex) => boost(`catalog:${ex.external_id}`),
    ).map((r) => r.item),
    custom: rankSearch(
      query,
      candidates.custom,
      (ex) => ({ name: ex.name, aliases: ex.aliases, muscles: [ex.primary_muscle], equipment: ex.equipment, pattern: ex.movement_pattern, kind: ex.category }),
      (ex) => boost(`custom:${ex.id}`),
    ).map((r) => r.item),
  };
}

/**
 * A catalog exercise by id. A built-in id ("seed:12") resolves to its exact
 * catalog twin's picture and steps under the built-in name and id, so history
 * still reads the built-in's own sets (contracts/catalog/same-lift).
 */
export async function getCatalogExercise(externalId: string): Promise<CatalogExerciseRow | null> {
  const { supabase } = await authed();
  const seed = SEED_BY_ID.get(seedIdFromExternal(externalId) ?? -1);
  const lookup = seed ? twinOf(externalId) : externalId;
  const { data } = lookup ? await supabase.from("exercises").select("*").eq("external_id", lookup).maybeSingle() : { data: null };
  const row = (data as CatalogExerciseRow | null) ?? null;
  if (!seed) return row;
  if (row) return { ...row, external_id: externalId, name: seed[1] };
  // A built-in exercise with no catalog twin still has a page: its own facts, your history.
  const [, name, muscle, secondary, equipment] = seed;
  return {
    external_id: externalId, name, body_part: muscle, equipment, target_muscle: muscle, secondary_muscles: secondary,
    movement_pattern: "", category: "strength", is_compound: secondary.length > 1, difficulty: "", instructions: [], gif_url: "", tips: "",
  } as unknown as CatalogExerciseRow;
}

export async function getCustomExercise(id: string): Promise<CustomExerciseRow | null> {
  const { supabase, userId } = await authed();
  const { data } = await supabase.from("user_exercises").select("*").eq("id", id).eq("user_id", userId).is("deleted_at", null).maybeSingle();
  return (data as CustomExerciseRow | null) ?? null;
}

export interface ExerciseHistoryPoint {
  logId: string;
  logName: string;
  startedAt: string;
  weight: number;
  reps: number;
  volume: number;
  oneRm: number;
}

export async function getExerciseHistory(
  ref: { ref_type: string; catalog_external_id?: string; custom_id?: string },
  limit = 60,
): Promise<ExerciseHistoryPoint[]> {
  const { supabase, userId } = await authed();
  let setQuery = supabase
    .from("set_entries")
    .select("workout_log_id,weight,reps,completed,set_type")
    .eq("user_id", userId)
    .is("deleted_at", null)
    .eq("completed", true)
    .order("created_at", { ascending: false })
    .limit(limit * 4);
  if (ref.ref_type === "catalog") setQuery = setQuery.eq("ref_type", "catalog").eq("catalog_external_id", ref.catalog_external_id ?? "");
  else setQuery = setQuery.eq("ref_type", "custom").eq("user_exercise_id", ref.custom_id ?? "");
  const { data: sets } = await setQuery;
  const logIds = [...new Set(((sets ?? []) as { workout_log_id: string }[]).map((s) => s.workout_log_id))].slice(0, limit);
  if (logIds.length === 0) return [];
  const { data: logs } = await supabase.from("workout_logs").select("id,name,started_at").in("id", logIds).eq("user_id", userId);
  const logById = new Map(((logs ?? []) as { id: string; name: string; started_at: string }[]).map((l) => [l.id, l]));
  const points: ExerciseHistoryPoint[] = [];
  for (const s of (sets ?? []) as { workout_log_id: string; weight: number; reps: number; set_type: string }[]) {
    if (s.set_type !== "working") continue;
    const log = logById.get(s.workout_log_id);
    if (!log) continue;
    points.push({
      logId: log.id,
      logName: log.name,
      startedAt: log.started_at,
      weight: s.weight,
      reps: s.reps,
      volume: s.weight * s.reps,
      oneRm: s.reps <= 1 ? s.weight : s.weight * (1 + s.reps / 30),
    });
  }
  return points.sort((a, b) => +new Date(a.startedAt) - +new Date(b.startedAt)).slice(-limit);
}

export interface WeekBucket {
  weekStart: string;
  sessions: number;
  volume: number;
}

export async function getVolumeSeries(weeks = 12): Promise<WeekBucket[]> {
  const { supabase, userId } = await authed();
  const since = new Date();
  since.setDate(since.getDate() - weeks * 7);
  const [{ data: profile }, { data }] = await Promise.all([
    supabase.from("profiles").select("unit").eq("user_id", userId).maybeSingle(),
    supabase
      .from("workout_logs")
      .select("id,started_at,total_volume,unit")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .not("ended_at", "is", null)
      .gte("started_at", since.toISOString())
      .order("started_at", { ascending: true }),
  ]);
  const displayUnit = ((profile as { unit: string } | null)?.unit ?? "metric");
  const logs = (data ?? []) as { id: string; started_at: string; total_volume: number; unit: string }[];
  const unitByLog = new Map(logs.map((l) => [l.id, l.unit]));
  const workingByLog = await getWorkingVolumesForLogs(
    logs.map((l) => l.id),
    unitByLog,
    displayUnit,
  );
  const buckets = new Map<string, WeekBucket>();
  for (const l of logs) {
    const d = new Date(l.started_at);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    const key = d.toISOString().slice(0, 10);
    const b = buckets.get(key) ?? { weekStart: key, sessions: 0, volume: 0 };
    b.sessions += 1;
    b.volume += workingByLog.get(l.id) ?? toDisplayWeight(l.total_volume ?? 0, l.unit, displayUnit);
    buckets.set(key, b);
  }
  return [...buckets.values()];
}

export async function getBodyweight(limit = 200): Promise<BodyweightRow[]> {
  const { supabase, userId } = await authed();
  const { data } = await supabase
    .from("bodyweight_entries")
    .select("*")
    .eq("user_id", userId)
    .is("deleted_at", null)
    .order("recorded_at", { ascending: true })
    .limit(limit);
  return (data ?? []) as BodyweightRow[];
}

export async function getMeasurements(metric: string, limit = 200): Promise<MeasurementRow[]> {
  const { supabase, userId } = await authed();
  let q = supabase.from("body_measurements").select("*").eq("user_id", userId).is("deleted_at", null).order("recorded_at", { ascending: true }).limit(limit);
  if (metric) q = q.eq("metric", metric);
  const { data } = await q;
  return (data ?? []) as MeasurementRow[];
}

export async function getMeasurementMetrics(): Promise<string[]> {
  const { supabase, userId } = await authed();
  const { data } = await supabase.from("body_measurements").select("metric").eq("user_id", userId).is("deleted_at", null).limit(1000);
  return [...new Set(((data ?? []) as { metric: string }[]).map((r) => r.metric))];
}

/** The person's character look (Appearance → Character), validated; 'eyes' by default. */
export async function getMascot(): Promise<MascotPref> {
  const prefs = await getPrefs().catch(() => ({}) as Record<string, unknown>);
  return isMascotPref(prefs.mascot) ? prefs.mascot : DEFAULT_MASCOT;
}

/** Cached per request: the layout (mascot) and Home both read it. */
export const getPrefs = cache(async function getPrefs(): Promise<Record<string, unknown>> {
  const { supabase, userId } = await authed();
  const { data } = await supabase.from("user_preferences").select("payload").eq("user_id", userId).maybeSingle();
  return ((data as { payload: Record<string, unknown> } | null)?.payload ?? {}) as Record<string, unknown>;
});

export interface MuscleSlice {
  muscle: string;
  sets: number;
  volume: number;
}

/**
 * Completed working sets per muscle, counted like MCP's training summary
 * (src/contracts/mcp/tools.ts weeklyMuscleSets): primary 1, each secondary
 * 0.5, catalog spellings folded onto app muscles. Bodyweight sets count.
 * Volume is primary-only.
 */
export async function getMuscleSplit(days = 30): Promise<MuscleSlice[]> {
  const { supabase, userId } = await authed();
  const since = new Date();
  since.setDate(since.getDate() - days);
  const { data: sets } = await supabase
    .from("set_entries")
    .select("ref_type,catalog_external_id,user_exercise_id,weight,reps")
    .eq("user_id", userId)
    .is("deleted_at", null)
    .eq("completed", true)
    .or("set_type.eq.working,set_type.is.null")
    .gt("reps", 0)
    .gte("created_at", since.toISOString())
    .limit(5000);
  const rows = (sets ?? []) as { ref_type: string; catalog_external_id: string | null; user_exercise_id: string | null; weight: number; reps: number }[];
  const names = await resolveExercises(rows);
  const byMuscle = new Map<string, MuscleSlice>();
  const bump = (raw: string, sets: number, volume: number) => {
    const muscle = catalogMuscle(raw);
    const slice = byMuscle.get(muscle) ?? { muscle, sets: 0, volume: 0 };
    slice.sets += sets;
    slice.volume += volume;
    byMuscle.set(muscle, slice);
  };
  for (const s of rows) {
    const key = `${s.ref_type}:${s.ref_type === "catalog" ? s.catalog_external_id : s.user_exercise_id}`;
    const ex = names.get(key);
    const primary = ex?.muscle ? catalogMuscle(ex.muscle) : "other";
    bump(primary, 1, s.weight * s.reps);
    for (const m of ex?.secondary ?? []) {
      if (catalogMuscle(m) !== primary) bump(m, 0.5, 0);
    }
  }
  return [...byMuscle.values()].sort((a, b) => b.sets - a.sets);
}

export interface RecordRow {
  key: string;
  name: string;
  muscle: string;
  heaviest: number;
  bestE1rm: number;
  sets: number;
}

/** All-time bests per exercise from completed working sets (bounded scan). */
export async function getRecords(displayUnit: string): Promise<RecordRow[]> {
  const { supabase, userId } = await authed();
  const { data: sets } = await supabase
    .from("set_entries")
    .select("workout_log_id,ref_type,catalog_external_id,user_exercise_id,weight,reps")
    .eq("user_id", userId)
    .is("deleted_at", null)
    .eq("completed", true)
    .or("set_type.eq.working,set_type.is.null")
    .gt("weight", 0)
    .order("created_at", { ascending: false })
    .limit(5000);
  const rows = (sets ?? []) as { workout_log_id: string; ref_type: string; catalog_external_id: string | null; user_exercise_id: string | null; weight: number; reps: number }[];
  const logIds = [...new Set(rows.map((r) => r.workout_log_id))];
  const unitByLog = new Map<string, string>();
  // Chunked parallel: one round trip instead of one per 200 ids.
  const logChunks: string[][] = [];
  for (let i = 0; i < logIds.length; i += 200) logChunks.push(logIds.slice(i, i + 200));
  const [logResults, names] = await Promise.all([
    Promise.all(logChunks.map((chunk) => supabase.from("workout_logs").select("id,unit").in("id", chunk).eq("user_id", userId))),
    resolveExercises(rows),
  ]);
  for (const res of logResults) {
    for (const l of (res.data ?? []) as { id: string; unit: string }[]) unitByLog.set(l.id, l.unit);
  }
  const byKey = new Map<string, RecordRow>();
  for (const s of rows) {
    const key = `${s.ref_type}:${s.ref_type === "catalog" ? s.catalog_external_id : s.user_exercise_id}`;
    const resolved = names.get(key);
    if (!resolved) continue;
    const weight = toDisplayWeight(s.weight, unitByLog.get(s.workout_log_id) ?? displayUnit, displayUnit);
    const e1rm = s.reps <= 1 ? weight : weight * (1 + s.reps / 30);
    const cur = byKey.get(key) ?? { key, name: resolved.name, muscle: resolved.muscle, heaviest: 0, bestE1rm: 0, sets: 0 };
    cur.heaviest = Math.max(cur.heaviest, weight);
    cur.bestE1rm = Math.max(cur.bestE1rm, e1rm);
    cur.sets += 1;
    byKey.set(key, cur);
  }
  return [...byKey.values()].sort((a, b) => b.bestE1rm - a.bestE1rm);
}

/** Local-day training markers for the calendar heatmap. */
export async function getTrainingDays(year: number): Promise<Map<string, number>> {
  const { supabase, userId } = await authed();
  const { data } = await supabase
    .from("workout_logs")
    .select("started_at")
    .eq("user_id", userId)
    .is("deleted_at", null)
    .not("ended_at", "is", null)
    .gte("started_at", `${year}-01-01`)
    .lt("started_at", `${year + 1}-01-01`)
    .limit(2000);
  const days = new Map<string, number>();
  for (const l of (data ?? []) as { started_at: string }[]) {
    const d = new Date(l.started_at);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    days.set(key, (days.get(key) ?? 0) + 1);
  }
  return days;
}

export { NOT_DELETED };

/**
 * Profile page body (PROFILE.md §4): totals, week buckets for chart, strip
 * and streak (the contract's bucketing, same as the app), pinned lifts.
 * Volume here is in the display unit (web converts per log).
 */
export async function getProfilePage(profile: ProfileRow): Promise<{
  totalWorkouts: number;
  weeks: ReturnType<typeof weeklyBuckets>;
  streakWeeks: number;
  pinned: RecordRow[];
  recent: WorkoutLogRow[];
}> {
  const { supabase, userId } = await authed();
  const now = Date.now();
  const since = new Date(now - 104 * 7 * 86_400_000).toISOString();
  const [{ count }, { data }, recent] = await Promise.all([
    supabase.from("workout_logs").select("id", { count: "exact", head: true }).eq("user_id", userId).is("deleted_at", null).not("ended_at", "is", null),
    supabase
      .from("workout_logs")
      .select("id,started_at,ended_at,total_volume,unit")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .not("ended_at", "is", null)
      .gte("started_at", since)
      .order("started_at", { ascending: true }),
    getWorkouts(5),
  ]);
  const displayUnit = profile.unit ?? "metric";
  const logs = (data ?? []) as { id: string; started_at: string; ended_at: string; total_volume: number; unit: string }[];
  const recentIds = logs.filter((l) => Date.parse(l.started_at) >= now - 13 * 7 * 86_400_000);
  const working = await getWorkingVolumesForLogs(
    recentIds.map((l) => l.id),
    new Map(recentIds.map((l) => [l.id, l.unit])),
    displayUnit,
  );
  const points = logs.map((l) => ({
    startedAt: Date.parse(l.started_at),
    volumeKg: working.get(l.id) ?? toDisplayWeight(l.total_volume ?? 0, l.unit, displayUnit),
    durationMs: Date.parse(l.ended_at) - Date.parse(l.started_at),
  }));
  const streakWeeks = weekStreak(weeklyBuckets(points, now, 1, 104));
  const pinnedKeys = parsePinned(profile.pinned_lifts);
  const pinned = pinnedKeys.length ? (await getRecords(displayUnit)) : [];
  const byKey = new Map(pinned.map((r) => [r.key, r]));
  return {
    totalWorkouts: count ?? 0,
    weeks: weeklyBuckets(points, now, 1),
    streakWeeks,
    pinned: pinnedKeys.flatMap((k) => (byKey.has(k) ? [byKey.get(k)!] : [])),
    recent: recent.logs,
  };
}

function parsePinned(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string").slice(0, 3) : [];
}

const DAY_MS = 86_400_000;

export interface ActivePlanInputs {
  programId: string;
  name: string;
  weeks: number;
  /** First day (day number in the viewer's calendar). */
  startDay: number;
  adjustments: PlanAdjustments;
  slots: { week: number; day: number; routineId: string | null; name: string | null }[];
  /** Finished workouts since the start; startedAt is shifted into the viewer's day (see zoneOffsetMs). */
  workouts: { startedAt: number; routineId: string | null; name: string | null }[];
  /** Primary muscles per plan routine, for the 48 h rule when shifting. */
  muscles: Map<string, string[]>;
  /** "Now", shifted like the workouts. */
  now: number;
  offset: number;
}

/**
 * Everything the plan calendar needs (contracts/plans/plan-shift), cached per
 * request so the dashboard, sidebar and plan page share one read: the active
 * row, its plan, slots, routines' muscles and the workouts since the start.
 * Days are the viewer's (Vercel's IP timezone), like the dashboard.
 */
export const getActivePlanInputs = cache(async function getActivePlanInputs(): Promise<ActivePlanInputs | null> {
  const { supabase, userId } = await authed();
  const [{ data: activeRow }, today] = await Promise.all([
    supabase.from("user_active_program").select("custom_program_id, started_at, starts_on, adjustments").eq("user_id", userId).is("deleted_at", null).maybeSingle(),
    localToday(),
  ]);
  const a = activeRow as { custom_program_id: string | null; started_at: string | null; starts_on: string | null; adjustments: unknown } | null;
  if (!a?.custom_program_id || !a.started_at) return null;
  const offset = zoneOffsetMs(today.tz);
  // starts_on is the phone's chosen date; an older row only has the timestamp, read in the viewer's zone.
  const startDay = startDayOfRow({ started_at: new Date(Date.parse(a.started_at) + offset).toISOString(), starts_on: a.starts_on });
  if (startDay === null) return null;
  const since = new Date(startDay * DAY_MS - offset).toISOString();
  const [progRes, slotsRes, logsRes] = await Promise.all([
    supabase.from("user_programs").select("name, weeks").eq("id", a.custom_program_id).eq("user_id", userId).is("deleted_at", null).maybeSingle(),
    supabase.from("user_program_workouts").select("week, day, ref_type, user_template_id").eq("program_id", a.custom_program_id).eq("user_id", userId).is("deleted_at", null),
    supabase
      .from("workout_logs")
      .select("started_at, name, template_id")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .not("ended_at", "is", null)
      .gte("started_at", since)
      .order("started_at")
      .limit(1000),
  ]);
  const prog = progRes.data as { name: string; weeks: number } | null;
  if (!prog) return null;
  const slotRows = (slotsRes.data ?? []) as { week: number; day: number; ref_type: string; user_template_id: string | null }[];
  const routineIds = [...new Set(slotRows.map((r) => (r.ref_type === "custom" ? r.user_template_id : null)).filter((x): x is string => !!x))];
  const [namesRes, rowsRes] = routineIds.length
    ? await Promise.all([
        supabase.from("user_templates").select("id, name").eq("user_id", userId).in("id", routineIds),
        supabase.from("user_template_exercises").select("template_id, ref_type, catalog_external_id, user_exercise_id").eq("user_id", userId).is("deleted_at", null).in("template_id", routineIds),
      ])
    : [{ data: [] }, { data: [] }];
  const names = new Map(((namesRes.data ?? []) as { id: string; name: string }[]).map((r) => [r.id, r.name]));
  const exRows = (rowsRes.data ?? []) as { template_id: string; ref_type: string; catalog_external_id: string | null; user_exercise_id: string | null }[];
  const resolved = exRows.length ? await resolveExercises(exRows) : new Map<string, ResolvedExercise>();
  const muscles = new Map<string, string[]>();
  for (const r of exRows) {
    const ex = resolved.get(`${r.ref_type}:${r.ref_type === "catalog" ? r.catalog_external_id : r.user_exercise_id}`);
    if (!ex?.muscle) continue;
    const m = catalogMuscle(ex.muscle);
    const list = muscles.get(r.template_id) ?? [];
    if (!list.includes(m)) list.push(m);
    muscles.set(r.template_id, list);
  }
  return {
    programId: a.custom_program_id,
    name: prog.name,
    weeks: prog.weeks,
    startDay,
    adjustments: sanitizeAdjustments(a.adjustments),
    slots: slotRows.map((r) => {
      const id = r.ref_type === "custom" ? r.user_template_id : null;
      return { week: r.week, day: r.day, routineId: id, name: id ? names.get(id) ?? null : null };
    }),
    workouts: ((logsRes.data ?? []) as { started_at: string; name: string | null; template_id: string | null }[]).map((l) => ({
      startedAt: Date.parse(l.started_at) + offset,
      routineId: l.template_id,
      name: l.name,
    })),
    muscles,
    now: Date.now() + offset,
    offset,
  };
});

/** Progress on the shared calendar for the active plan's inputs. */
export function activePlanProgress(p: ActivePlanInputs) {
  return planProgress<string>({
    startedAt: p.startDay * DAY_MS,
    weeks: p.weeks,
    schedule: p.slots,
    workouts: p.workouts,
    now: p.now,
    adjust: p.adjustments,
    muscles: (id) => p.muscles.get(id),
  });
}

/**
 * The active plan's overview by the shared contract (PLANS.md): the same
 * phases, week, shifted sessions, adherence and sets-vs-band the app shows.
 * Null unless this plan is the active one. A fixed number of queries.
 */
export async function getPlanOverview(programId: string): Promise<PlanOverview | null> {
  const p = await getActivePlanInputs();
  if (!p || p.programId !== programId) return null;
  const { supabase, userId } = await authed();
  // Pauses move the weeks, so this week's window comes from the calendar (shifted ms → real UTC).
  const win = planWeekWindow(activePlanProgress(p));
  const weekTemplates = p.slots.filter((s) => s.week === win.week && s.routineId).map((s) => s.routineId as string);
  const realFrom = win.from - p.offset;
  const realTo = win.to - p.offset;
  const [logsRes, profileRes, plannedRes] = await Promise.all([
    supabase
      .from("workout_logs")
      .select("id")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .not("ended_at", "is", null)
      .gte("started_at", new Date(realFrom).toISOString())
      .lt("started_at", new Date(realTo).toISOString())
      .limit(100),
    supabase.from("profiles").select("experience_level").eq("user_id", userId).is("deleted_at", null).maybeSingle(),
    weekTemplates.length
      ? supabase
          .from("user_template_exercises")
          .select("template_id, ref_type, catalog_external_id, user_exercise_id, target_sets")
          .eq("user_id", userId)
          .is("deleted_at", null)
          .in("template_id", [...new Set(weekTemplates)])
      : Promise.resolve({ data: [] }),
  ]);
  const weekLogIds = ((logsRes.data ?? []) as { id: string }[]).map((l) => l.id);
  const { data: setRows } = weekLogIds.length
    ? await supabase
        .from("set_entries")
        .select("ref_type, catalog_external_id, user_exercise_id, weight, reps, completed, set_type")
        .eq("user_id", userId)
        .is("deleted_at", null)
        .eq("completed", true)
        .in("workout_log_id", weekLogIds)
        .limit(5000)
    : { data: [] };
  type Ref = { ref_type: string; catalog_external_id: string | null; user_exercise_id: string | null };
  const sets = ((setRows ?? []) as (Ref & { reps: number; set_type: string | null })[]).filter(
    (s) => (s.set_type ?? "working") === "working" && s.reps > 0,
  );
  const planned = (plannedRes.data ?? []) as (Ref & { template_id: string; target_sets: number })[];
  const names = await resolveExercises([...sets, ...planned]);
  const keyOf = (r: Ref) => `${r.ref_type}:${r.ref_type === "catalog" ? r.catalog_external_id : r.user_exercise_id}`;
  const muscles = (r: Ref) => {
    const ex = names.get(keyOf(r));
    return { primary: ex?.muscle ? catalogMuscle(ex.muscle) : null, secondary: (ex?.secondary ?? []).map(catalogMuscle) };
  };
  const times = new Map<string, number>();
  for (const t of weekTemplates) times.set(t, (times.get(t) ?? 0) + 1);
  const level = (profileRes.data as { experience_level?: string | null } | null)?.experience_level;
  return planOverview({
    weeks: p.weeks,
    startedAt: p.startDay * DAY_MS,
    slots: p.slots,
    workouts: p.workouts,
    now: p.now,
    experience: level === "beginner" || level === "advanced" ? level : "intermediate",
    adjust: p.adjustments,
    muscles: (id) => p.muscles.get(String(id)),
    doneSets: fractionalSets(sets.map((s) => ({ sets: 1, ...muscles(s) }))),
    plannedSets: weekTemplates.length
      ? fractionalSets(planned.map((r) => ({ sets: (r.target_sets ?? 0) * (times.get(r.template_id) ?? 1), ...muscles(r) })))
      : null,
  });
}

/**
 * Key-lift progress for the active plan (contracts/plans/plan-goal): the same
 * status the app and MCP give. Two set queries (catalog and custom refs), no
 * per-lift round trips. The line runs to the plan's end, pauses included.
 */
export async function getKeyLiftProgress(rawLifts: unknown): Promise<KeyLiftProgress[]> {
  const lifts = sanitizeKeyLifts(rawLifts);
  if (!lifts.length) return [];
  const p = await getActivePlanInputs();
  if (!p) return [];
  const { supabase, userId } = await authed();
  const progress = activePlanProgress(p);
  const start = p.startDay * DAY_MS - p.offset;
  const end = progress.endsOn - p.offset;
  const ext = lifts.filter((l) => l.key.startsWith("catalog:")).flatMap((l) => {
    const e = l.key.slice(8);
    return e.startsWith("seed:") ? [e, e.replace("seed:", "seed_")] : [e];
  });
  const custom = lifts.filter((l) => l.key.startsWith("custom:")).map((l) => l.key.slice(7));
  // Inner join on the workout so sets from a deleted workout don't count (the app's query does the same).
  const cols = "ref_type, catalog_external_id, user_exercise_id, weight, reps, set_type, created_at, workout_logs!inner(deleted_at)";
  const base = () =>
    supabase.from("set_entries").select(cols).eq("user_id", userId).is("deleted_at", null).is("workout_logs.deleted_at", null).eq("completed", true).gt("weight", 0).gt("reps", 0).limit(5000);
  const [catRes, cusRes] = await Promise.all([
    ext.length ? base().in("catalog_external_id", ext) : Promise.resolve({ data: [] }),
    custom.length ? base().in("user_exercise_id", custom) : Promise.resolve({ data: [] }),
  ]);
  type Row = { ref_type: string; catalog_external_id: string | null; user_exercise_id: string | null; weight: number; reps: number; set_type: string | null; created_at: string };
  const byKey = new Map<string, LiftPoint[]>();
  for (const r of [...((catRes.data ?? []) as Row[]), ...((cusRes.data ?? []) as Row[])]) {
    if ((r.set_type ?? "working") !== "working") continue;
    const k = normalizeLiftKey(r.ref_type === "custom" ? `custom:${r.user_exercise_id}` : `catalog:${r.catalog_external_id}`);
    const list = byKey.get(k) ?? [];
    list.push({ at: Date.parse(r.created_at), weightKg: r.weight, reps: r.reps });
    byKey.set(k, list);
  }
  return lifts.map((l) => keyLiftProgress(l, byKey.get(normalizeLiftKey(l.key)) ?? [], start, end, Date.now()));
}

/**
 * The active plan's report (contracts/plans/plan-report): same contract and
 * sentence as the app, MCP and Ask. Sets are moved into the overview's
 * viewer-day frame (+offset) so they land in the right plan week. A fixed
 * number of queries: plan logs, their exercises' sets, names, bodyweight.
 */
export async function getPlanReport(overview: PlanOverview, lifts: readonly KeyLiftProgress[]): Promise<PlanReport | null> {
  const p = await getActivePlanInputs();
  if (!p) return null;
  const { supabase, userId } = await authed();
  const realStart = overview.progress.startsOn - p.offset;
  const [logsRes, profileRes, bwRes] = await Promise.all([
    supabase.from("workout_logs").select("id").eq("user_id", userId).is("deleted_at", null).not("ended_at", "is", null).gte("started_at", new Date(realStart).toISOString()).limit(300),
    supabase.from("profiles").select("experience_level").eq("user_id", userId).is("deleted_at", null).maybeSingle(),
    supabase.from("bodyweight_entries").select("weight, unit, recorded_at").eq("user_id", userId).is("deleted_at", null).gte("recorded_at", new Date(realStart).toISOString()).limit(400),
  ]);
  type Ref = { ref_type: string; catalog_external_id: string | null; user_exercise_id: string | null };
  const logIds = ((logsRes.data ?? []) as { id: string }[]).map((l) => l.id);
  const { data: planRefs } = logIds.length
    ? await supabase.from("set_entries").select("ref_type, catalog_external_id, user_exercise_id").eq("user_id", userId).is("deleted_at", null).in("workout_log_id", logIds).limit(5000)
    : { data: [] };
  const refs = (planRefs ?? []) as Ref[];
  const ext = [...new Set(refs.filter((r) => r.ref_type === "catalog" && r.catalog_external_id).map((r) => r.catalog_external_id as string))];
  const custom = [...new Set(refs.filter((r) => r.ref_type === "custom" && r.user_exercise_id).map((r) => r.user_exercise_id as string))];
  const cols = "ref_type, catalog_external_id, user_exercise_id, weight, reps, set_type, created_at, workout_logs!inner(deleted_at, ended_at)";
  const base = () =>
    supabase.from("set_entries").select(cols).eq("user_id", userId).is("deleted_at", null).is("workout_logs.deleted_at", null).not("workout_logs.ended_at", "is", null).eq("completed", true).gt("reps", 0).limit(5000);
  const [catRes, cusRes] = await Promise.all([
    ext.length ? base().in("catalog_external_id", ext) : Promise.resolve({ data: [] }),
    custom.length ? base().in("user_exercise_id", custom) : Promise.resolve({ data: [] }),
  ]);
  type Row = Ref & { weight: number; reps: number; set_type: string | null; created_at: string };
  const rows = [...((catRes.data ?? []) as Row[]), ...((cusRes.data ?? []) as Row[])].filter((r) => (r.set_type ?? "working") === "working");
  const names = await resolveExercises(rows);
  const keyOf = (r: Ref) => `${r.ref_type}:${r.ref_type === "catalog" ? r.catalog_external_id : r.user_exercise_id}`;
  const level = (profileRes.data as { experience_level?: string | null } | null)?.experience_level;
  return planReport({
    progress: overview.progress,
    phases: overview.phases,
    experience: level === "beginner" || level === "advanced" ? level : "intermediate",
    lifts,
    sets: rows.map((r) => {
      const ex = names.get(keyOf(r));
      return {
        key: keyOf(r),
        name: ex?.name ?? "Exercise",
        at: Date.parse(r.created_at) + p.offset,
        weightKg: r.weight,
        reps: r.reps,
        primary: ex?.muscle ? catalogMuscle(ex.muscle) : null,
        secondary: (ex?.secondary ?? []).map(catalogMuscle),
      };
    }),
    bodyweight: ((bwRes.data ?? []) as { weight: number; unit: string | null; recorded_at: string }[]).map((r) => ({
      at: Date.parse(r.recorded_at) + p.offset,
      kg: r.unit === "lb" ? r.weight * 0.45359237 : r.weight,
    })),
    now: p.now,
  });
}

/**
 * Plan suggestions for the web plan page (contracts/plans/plan-adapt): stalls
 * from the same review as /progress, no check-in (that's on the phone).
 */
export async function getPlanSuggestions(overview: PlanOverview): Promise<{ suggestions: PlanSuggestion[]; light: string[] } | null> {
  const p = await getActivePlanInputs();
  if (!p) return null;
  const review = await getProgression().catch(() => null);
  const suggestions = planSuggestions({
    overview,
    adjust: p.adjustments,
    stalls: (review?.findings ?? []).filter((f) => f.status === "open").map((f) => ({ name: f.name, cause: f.cause })),
    readiness: null,
  });
  return { suggestions, light: p.adjustments.light ?? [] };
}

/** Weigh-in trend for the active plan's body goal (contracts/plans/arcs); UTC days. */
export async function getPlanBodyTrend(bodyGoal: BodyGoal): Promise<BodyTrend | null> {
  const p = await getActivePlanInputs();
  if (!p) return null;
  const { supabase, userId } = await authed();
  const start = p.startDay * DAY_MS - p.offset;
  const { data } = await supabase
    .from("bodyweight_entries")
    .select("weight, unit, recorded_at")
    .eq("user_id", userId)
    .is("deleted_at", null)
    .gte("recorded_at", new Date(start - 14 * 86_400_000).toISOString())
    .order("recorded_at")
    .limit(400);
  const rows = (data ?? []) as { weight: number; unit: string | null; recorded_at: string }[];
  return bodyTrend(bodyGoal, rows.map((r) => ({ at: Date.parse(r.recorded_at), kg: r.unit === "lb" ? r.weight * 0.45359237 : r.weight })), start, Date.now());
}
