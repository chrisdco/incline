import { cache } from "react";

import { supabaseForUser } from "./supabase";
import { localToday } from "./viewer-day";
import { getActivePlanInputs, getRoutine } from "./queries";
import { dayNumberOf, pickNextWorkout } from "../../../src/contracts/plans/next-workout";

/** What the dashboard leads with: the same pick as the app's Home "Today" card. */
export interface NextWorkout {
  source: "program" | "suggested";
  /** Program name and week when it comes from the active program. */
  program: { name: string; week: number; finished?: boolean; startsOn?: string; movedFrom?: string } | null;
  /** Active program says today is a rest day. */
  restDay: boolean;
  routine: {
    id: string;
    name: string;
    minutes: number;
    exercises: { name: string; sets: number; reps: string }[];
    more: number;
    muscles: string[];
  } | null;
}

/**
 * The shared rule (src/contracts/plans/next-workout.ts), the same pick as the
 * app's Home "Today" card, Claude (get_training_summary) and Ask. Bundled
 * (seed) programs and routines live in the app, so the web falls back to the
 * suggestion for those.
 */
/** Cached per request: Home and the sidebar's Today block share one read. */
export const getNextWorkout = cache(async function getNextWorkout(): Promise<NextWorkout> {
  const { supabase, userId } = await supabaseForUser();
  const today = await localToday();

  const [plan, lastRes, firstRes] = await Promise.all([
    getActivePlanInputs(),
    supabase
      .from("workout_logs")
      .select("template_id,started_at")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .not("ended_at", "is", null)
      .not("template_id", "is", null)
      .order("started_at", { ascending: false })
      .limit(60),
    supabase.from("user_templates").select("id").eq("user_id", userId).is("deleted_at", null).order("name").limit(1),
  ]);

  const logs = (lastRes.data ?? []) as { template_id: string; started_at: string }[];
  const trainedIds = [...new Set(logs.map((l) => l.template_id))];
  const { data: aliveRows } = trainedIds.length
    ? await supabase.from("user_templates").select("id").eq("user_id", userId).is("deleted_at", null).in("id", trainedIds)
    : { data: [] };
  const alive = new Set(((aliveRows ?? []) as { id: string }[]).map((r) => r.id));

  const pick = pickNextWorkout<string>({
    program: plan
      ? {
          name: plan.name,
          weeks: plan.weeks,
          startedDay: plan.startDay,
          slots: plan.slots,
          // Shifted into the viewer's calendar (getActivePlanInputs), so the UTC day is their day.
          workouts: plan.workouts.map((w) => ({ day: Math.floor(w.startedAt / 86_400_000), routineId: w.routineId })),
          adjust: plan.adjustments,
          muscles: (id) => plan.muscles.get(id),
        }
      : null,
    today: { day: dayNumberOf(today.ymd), weekdayMon1: today.weekdayMon1 },
    recent: logs.map((l) => ({ routineId: l.template_id, startedAt: Date.parse(l.started_at) })),
    fallbackRoutineId: (firstRes.data?.[0] as { id: string } | undefined)?.id ?? null,
    now: Date.now(),
    alive: (id) => alive.has(id),
  });
  const program: NextWorkout["program"] = pick.program
    ? { name: pick.program.name, week: pick.program.week, finished: pick.program.finished, startsOn: pick.program.startsOn, movedFrom: pick.program.movedFrom }
    : null;
  const restDay = pick.restDay;
  const routineId = pick.routineId;

  const detail = routineId ? await getRoutine(routineId) : null;
  const routine: NextWorkout["routine"] = detail
    ? (() => {
        const rows = detail.exercises.map((e) => {
          const ex = detail.names.get(`${e.ref_type}:${e.ref_type === "catalog" ? e.catalog_external_id : e.user_exercise_id}`);
          const reps = e.target_reps_min === e.target_reps_max ? `${e.target_reps_min}` : `${e.target_reps_min}–${e.target_reps_max}`;
          return { name: ex?.name ?? "Exercise", sets: e.target_sets, reps, muscle: ex?.muscle ?? null };
        });
        return {
          id: detail.routine.id,
          name: detail.routine.name,
          minutes: detail.routine.estimated_minutes,
          exercises: rows.slice(0, 5).map(({ name, sets, reps }) => ({ name, sets, reps })),
          more: Math.max(0, rows.length - 5),
          muscles: [...new Set(rows.map((r) => r.muscle).filter((m): m is string => !!m))],
        };
      })()
    : null;

  return { source: pick.source, program, restDay, routine };
});
