import { cache } from "react";

import { must } from "./all-rows";
import { supabaseForUser } from "./supabase";
import { localToday, zoneOffsetMs } from "./viewer-day";
import { getActivePlanInputs, getRoutine, muscleLabels, routineFacts } from "./queries";
import { workoutSentence } from "../../../src/contracts/templates/last-done";
import { dayNumberOf, pickNextWorkout, restDayCopy } from "../../../src/contracts/plans/next-workout";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** What the dashboard leads with: the same pick as the app's Home "Today" card. */
export interface NextWorkout {
  source: "program" | "suggested";
  /** Program name and week when it comes from the active program. */
  program: { name: string; week: number; finished?: boolean; startsOn?: string; movedFrom?: string } | null;
  /** Active program says today is a rest day. */
  restDay: boolean;
  /** The words for a day with nothing left; `routine` is then the plan's next session. */
  rest: { title: string; line: string } | null;
  routine: {
    id: string;
    name: string;
    /** Muscles, usual time and when it was last done: the app's Home sentence. */
    sentence: string;
    /** Your usual time, else the routine's estimate. The sidebar shows it on its own. */
    minutes: number | null;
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

  const [plan, lastRes, routinesRes] = await Promise.all([
    getActivePlanInputs(),
    supabase
      .from("workout_logs")
      .select("template_id,started_at,duration_seconds")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .not("ended_at", "is", null)
      .not("template_id", "is", null)
      .order("started_at", { ascending: false })
      .limit(1000),
    // Every live routine id (small): the fallback pick, and which trained ones still exist, without a second trip.
    supabase.from("user_templates").select("id").eq("user_id", userId).is("deleted_at", null).order("name").limit(1000),
  ]);

  const logs = (must(lastRes) ?? []) as { template_id: string; started_at: string; duration_seconds: number }[];
  const routineIds = ((must(routinesRes) ?? []) as { id: string }[]).map((r) => r.id);
  const alive = new Set(routineIds);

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
    recent: logs.slice(0, 60).map((l) => ({ routineId: l.template_id, startedAt: Date.parse(l.started_at) })),
    fallbackRoutineId: routineIds[0] ?? null,
    now: Date.now(),
    alive: (id) => alive.has(id),
  });
  const program: NextWorkout["program"] = pick.program
    ? { name: pick.program.name, week: pick.program.week, finished: pick.program.finished, startsOn: pick.program.startsOn, movedFrom: pick.program.movedFrom }
    : null;
  const restDay = pick.restDay;
  const routineId = pick.routineId ?? pick.upNext?.routineId ?? null;

  const detail = routineId ? await getRoutine(routineId) : null;
  const facts = routineId ? routineFacts(logs).get(routineId) : undefined;
  const zone = zoneOffsetMs(today.tz);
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
          minutes: facts?.minutes ?? detail.routine.estimated_minutes ?? null,
          sentence: workoutSentence({
            muscles: muscleLabels(rows.map((r) => r.muscle)),
            minutes: facts?.minutes ?? detail.routine.estimated_minutes ?? null,
            // Both in the viewer's calendar, so "yesterday" is their yesterday.
            lastDoneAt: facts?.lastDoneAt != null ? facts.lastDoneAt + zone : null,
            now: Date.now() + zone,
          }),
          exercises: rows.slice(0, 5).map(({ name, sets, reps }) => ({ name, sets, reps })),
          more: Math.max(0, rows.length - 5),
          muscles: [...new Set(rows.map((r) => r.muscle).filter((m): m is string => !!m))],
        };
      })()
    : null;

  const ahead = pick.upNext;
  const rest = restDay
    ? restDayCopy(!!pick.doneToday, ahead && routine
        ? { name: routine.name, inDays: ahead.inDays, weekday: WEEKDAYS[(today.weekdayMon1 - 1 + ahead.inDays) % 7]! }
        : null)
    : null;
  return { source: pick.source, program, restDay, rest, routine };
});
