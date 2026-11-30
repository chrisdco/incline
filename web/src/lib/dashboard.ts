import { headers } from "next/headers";

import { supabaseForUser } from "./supabase";
import { getRoutine } from "./queries";

/** What the dashboard leads with: the same pick as the app's Home "Today" card. */
export interface NextWorkout {
  source: "program" | "suggested";
  /** Program name and week when it comes from the active program. */
  program: { name: string; week: number } | null;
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

const dayNumber = (ymd: string) => Math.floor(Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10)) / 86_400_000);

/**
 * Mirrors the app (src/db/queries/programs.ts getTodayProgramSlot and
 * templates.ts getSuggestedTemplate): an active custom program's slot for
 * today (week cycles from the activation day, Mon = 1), else the routine you
 * last finished, else your most-used routine this month, else your first.
 * Bundled (seed) programs and routines live in the app, so the web falls back
 * to the suggestion for those.
 */
export async function getNextWorkout(): Promise<NextWorkout> {
  const { supabase, userId } = await supabaseForUser();
  const today = await localToday();

  const [activeRes, lastRes] = await Promise.all([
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
  ]);

  let program: NextWorkout["program"] = null;
  let routineId: string | null = null;
  let restDay = false;

  const active = activeRes.data as { custom_program_id: string | null; started_at: string } | null;
  if (active?.custom_program_id) {
    const [programRes, slotsRes] = await Promise.all([
      supabase.from("user_programs").select("name,weeks").eq("id", active.custom_program_id).eq("user_id", userId).is("deleted_at", null).maybeSingle(),
      supabase
        .from("user_program_workouts")
        .select("week,day,ref_type,user_template_id")
        .eq("program_id", active.custom_program_id)
        .eq("user_id", userId)
        .is("deleted_at", null),
    ]);
    const p = programRes.data as { name: string; weeks: number } | null;
    if (p && p.weeks >= 1) {
      const elapsed = Math.max(0, dayNumber(today.ymd) - dayNumber(ymdIn(today.tz, active.started_at)));
      const week = (Math.floor(elapsed / 7) % p.weeks) + 1;
      const slot = ((slotsRes.data ?? []) as { week: number; day: number; ref_type: string; user_template_id: string | null }[]).find(
        (s) => s.week === week && s.day === today.weekdayMon1,
      );
      program = { name: p.name, week };
      if (!slot) restDay = true;
      else if (slot.ref_type === "custom" && slot.user_template_id) routineId = slot.user_template_id;
    }
  }

  if (!routineId && !restDay) {
    const logs = (lastRes.data ?? []) as { template_id: string; started_at: string }[];
    const monthAgo = Date.now() - 30 * 86_400_000;
    const counts = new Map<string, number>();
    for (const l of logs) if (new Date(l.started_at).getTime() >= monthAgo) counts.set(l.template_id, (counts.get(l.template_id) ?? 0) + 1);
    const frequent = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
    for (const candidate of [logs[0]?.template_id, frequent]) {
      if (candidate) {
        routineId = candidate;
        break;
      }
    }
    if (!routineId) {
      const { data } = await supabase.from("user_templates").select("id").eq("user_id", userId).is("deleted_at", null).order("name").limit(1);
      routineId = (data?.[0] as { id: string } | undefined)?.id ?? null;
    }
  }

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
}
