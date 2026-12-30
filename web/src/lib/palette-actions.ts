"use server";

import { z } from "zod";

import { supabaseForUser } from "./supabase";
import { searchExercises } from "./queries";
import { localToday } from "./viewer-day";

/** One row in the command palette; `sub` is the muted second line. */
export type PaletteEntry = { href: string; label: string; sub?: string };

/**
 * Loaded once when the palette first opens: routines, programs and recent
 * workouts, names only (light projection), filtered client-side as you type.
 */
export async function paletteIndexAction(): Promise<{ routines: PaletteEntry[]; programs: PaletteEntry[]; workouts: PaletteEntry[] }> {
  const { supabase, userId } = await supabaseForUser();
  const [{ tz }, routines, programs, workouts] = await Promise.all([
    localToday(),
    supabase.from("user_templates").select("id,name").eq("user_id", userId).is("deleted_at", null).order("name").limit(200),
    supabase.from("user_programs").select("id,name").eq("user_id", userId).is("deleted_at", null).order("name").limit(100),
    supabase
      .from("workout_logs")
      .select("id,name,started_at")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .not("ended_at", "is", null)
      .order("started_at", { ascending: false })
      .limit(30),
  ]);
  const day = new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric", timeZone: tz });
  return {
    routines: ((routines.data ?? []) as { id: string; name: string }[]).map((r) => ({ href: `/routines/${r.id}`, label: r.name, sub: "Routine" })),
    programs: ((programs.data ?? []) as { id: string; name: string }[]).map((p) => ({ href: `/programs/${p.id}`, label: p.name, sub: "Program" })),
    workouts: ((workouts.data ?? []) as { id: string; name: string; started_at: string }[]).map((w) => ({
      href: `/workouts/${w.id}`,
      label: w.name,
      sub: day.format(new Date(w.started_at)),
    })),
  };
}

const Query = z.string().trim().min(2).max(80);

/** Exercise lookup with the same ranking as the Exercises page (mirrors mobile). */
export async function paletteExercisesAction(input: unknown): Promise<PaletteEntry[]> {
  const parsed = Query.safeParse(input);
  if (!parsed.success) return [];
  const { catalog, custom } = await searchExercises(parsed.data, "");
  return [
    ...custom.slice(0, 4).map((ex) => ({ href: `/exercises/custom-${ex.id}`, label: ex.name, sub: `Your exercise · ${ex.primary_muscle}` })),
    ...catalog.slice(0, 8).map((ex) => ({ href: `/exercises/${ex.external_id}`, label: ex.name, sub: ex.target_muscle })),
  ].slice(0, 8);
}
