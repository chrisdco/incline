import { headers } from "next/headers";
import { cache } from "react";

import { supabaseForUser } from "./supabase";
import { getRoutine } from "./queries";
import { dayNumberOf, pickNextWorkout } from "../../../src/contracts/plans/next-workout";

/** What the dashboard leads with: the same pick as the app's Home "Today" card. */
export interface NextWorkout {
  source: "program" | "suggested";
  /** Program name and week when it comes from the active program. */
  program: { name: string; week: number; finished?: boolean } | null;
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

/** Local calendar date for the viewer (Vercel sends the IP's timezone; UTC otherwise). */
async function localToday(): Promise<{ ymd: string; weekdayMon1: number; tz: string }> {
  const tz = (await headers()).get("x-vercel-ip-timezone") || "UTC";
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", weekday: "short" }).formatToParts(new Date());
  } catch {
    parts = new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", year: "numeric", month: "2-digit", day: "2-digit", weekday: "short" }).formatToParts(new Date());
  }
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const weekdayMon1 = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(get("weekday")) + 1 || 1;
  return { ymd: `${get("year")}-${get("month")}-${get("day")}`, weekdayMon1, tz };
}

function ymdIn(tz: string, iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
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

  const [activeRes, lastRes, firstRes] = await Promise.all([
    supabase.from("user_active_program").select("custom_program_id,started_at").eq("user_id", userId).is("deleted_at", null).maybeSingle(),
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
  const active = activeRes.data as { custom_program_id: string | null; started_at: string } | null;
  const [programRes, slotsRes, aliveRes] = await Promise.all([
    active?.custom_program_id
      ? supabase.from("user_programs").select("name,weeks").eq("id", active.custom_program_id).eq("user_id", userId).is("deleted_at", null).maybeSingle()
      : Promise.resolve({ data: null }),
    active?.custom_program_id
      ? supabase
          .from("user_program_workouts")
          .select("week,day,ref_type,user_template_id")
          .eq("program_id", active.custom_program_id)
          .eq("user_id", userId)
          .is("deleted_at", null)
      : Promise.resolve({ data: [] }),
    trainedIds.length
      ? supabase.from("user_templates").select("id").eq("user_id", userId).is("deleted_at", null).in("id", trainedIds)
      : Promise.resolve({ data: [] }),
  ]);
  const p = programRes.data as { name: string; weeks: number } | null;
  const alive = new Set(((aliveRes.data ?? []) as { id: string }[]).map((r) => r.id));

  const pick = pickNextWorkout<string>({
    program:
      p && active
        ? {
            name: p.name,
            weeks: p.weeks,
            startedDay: dayNumberOf(ymdIn(today.tz, active.started_at)),
            slots: ((slotsRes.data ?? []) as { week: number; day: number; ref_type: string; user_template_id: string | null }[]).map((s) => ({
              week: s.week,
              day: s.day,
              routineId: s.ref_type === "custom" ? s.user_template_id : null,
            })),
          }
        : null,
    today: { day: dayNumberOf(today.ymd), weekdayMon1: today.weekdayMon1 },
    recent: logs.map((l) => ({ routineId: l.template_id, startedAt: Date.parse(l.started_at) })),
    fallbackRoutineId: (firstRes.data?.[0] as { id: string } | undefined)?.id ?? null,
    now: Date.now(),
    alive: (id) => alive.has(id),
  });
  const program: NextWorkout["program"] = pick.program ? { name: pick.program.name, week: pick.program.week, finished: pick.program.finished } : null;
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

  return { source: program ? "program" : "suggested", program, restDay, routine };
});
