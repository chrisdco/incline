"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { supabaseForUser } from "./supabase";
import { searchExercises } from "./queries";
import { diffRoutineRows, parseRoutineForm, type RoutineExerciseRef, type StoredRoutineRow } from "../../../src/contracts/templates/routine-form";
import { estimateRoutineMinutes } from "../../../src/contracts/mcp/tools";

export type SaveRoutineResult = { ok: true; id: string } | { ok: false; error: string };

const RoutineId = z.uuid();

function refresh(id: string) {
  revalidatePath("/routines");
  revalidatePath(`/routines/${id}`);
  revalidatePath("/");
}

/**
 * Saves a routine edited on the web. Same rows the app syncs
 * (user_templates + user_template_exercises), stamped with the server clock so
 * the phone pulls them on its next sync; rows that didn't change aren't
 * written, removed rows are soft-deleted. `id` null creates a routine.
 */
export async function saveRoutineAction(id: string | null, input: unknown): Promise<SaveRoutineResult> {
  const parsed = parseRoutineForm(input);
  if (!parsed.ok) return parsed;
  const form = parsed.value;
  if (id !== null && !RoutineId.safeParse(id).success) return { ok: false, error: "That routine doesn't exist." };

  const { supabase, userId } = await supabaseForUser();
  const now = new Date().toISOString();
  const minutes = estimateRoutineMinutes(form.rows);

  let routineId = id;
  let stored: StoredRoutineRow[] = [];
  if (routineId) {
    const [tplRes, rowsRes] = await Promise.all([
      supabase.from("user_templates").select("id").eq("id", routineId).eq("user_id", userId).is("deleted_at", null).maybeSingle(),
      supabase
        .from("user_template_exercises")
        .select("id,ref_type,catalog_external_id,user_exercise_id,sort_order,target_sets,target_reps_min,target_reps_max,rest_seconds,warmup_sets,notes,superset_group")
        .eq("template_id", routineId)
        .eq("user_id", userId)
        .is("deleted_at", null),
    ]);
    if (tplRes.error || rowsRes.error) return { ok: false, error: "Couldn't reach your routine. Nothing was saved. Try again." };
    if (!tplRes.data) return { ok: false, error: "That routine was deleted, maybe on your phone. Nothing was saved." };
    stored = (rowsRes.data ?? []) as StoredRoutineRow[];
    const { error } = await supabase
      .from("user_templates")
      .update({ name: form.name, description: form.description, estimated_minutes: minutes, updated_at: now })
      .eq("id", routineId)
      .eq("user_id", userId);
    if (error) return { ok: false, error: "Couldn't save. Check your connection and try again." };
  } else {
    routineId = randomUUID();
    const { error } = await supabase.from("user_templates").insert({
      id: routineId,
      user_id: userId,
      name: form.name,
      description: form.description,
      category: "strength",
      difficulty: "intermediate",
      estimated_minutes: minutes,
      created_at: now,
      updated_at: now,
    });
    if (error) return { ok: false, error: "Couldn't create the routine. Check your connection and try again." };
  }

  const { upserts, removedIds } = diffRoutineRows(stored, form.rows, () => randomUUID());
  if (upserts.length > 0) {
    const { error } = await supabase.from("user_template_exercises").upsert(
      // A row deleted on the phone meanwhile isn't in `stored`, so it comes back
      // under a new id rather than resurrecting the deleted one.
      upserts.map(({ isNew, ...row }) => ({ ...row, user_id: userId, template_id: routineId, updated_at: now, deleted_at: null })),
    );
    if (error) return { ok: false, error: "Saved the name, but not the exercises. Try again." };
  }
  if (removedIds.length > 0) {
    const { error } = await supabase
      .from("user_template_exercises")
      .update({ deleted_at: now, updated_at: now })
      .in("id", removedIds)
      .eq("user_id", userId);
    if (error) return { ok: false, error: "Saved, but removed exercises are still there. Try again." };
  }

  refresh(routineId);
  return { ok: true, id: routineId };
}

/** Soft delete: the phone pulls the deletion and drops the routine there too. */
export async function deleteRoutineAction(id: string): Promise<SaveRoutineResult> {
  if (!RoutineId.safeParse(id).success) return { ok: false, error: "That routine doesn't exist." };
  const { supabase, userId } = await supabaseForUser();
  const now = new Date().toISOString();
  const { error } = await supabase.from("user_templates").update({ deleted_at: now, updated_at: now }).eq("id", id).eq("user_id", userId).is("deleted_at", null);
  if (error) return { ok: false, error: "Couldn't delete. Try again." };
  await supabase.from("user_template_exercises").update({ deleted_at: now, updated_at: now }).eq("template_id", id).eq("user_id", userId).is("deleted_at", null);
  refresh(id);
  return { ok: true, id };
}

export interface PickerExercise {
  ref: RoutineExerciseRef;
  name: string;
  muscle: string;
  equipment: string;
}

/** Exercise picker for the editor: your exercises first, then the catalog (same ranking as Exercises). */
export async function searchPickerExercisesAction(input: unknown): Promise<PickerExercise[]> {
  const q = z.string().trim().min(1).max(80).safeParse(input);
  if (!q.success) return [];
  const { catalog, custom } = await searchExercises(q.data, "");
  return [
    ...custom.slice(0, 6).map((ex) => ({
      ref: { refType: "custom" as const, userExerciseId: ex.id },
      name: ex.name,
      muscle: ex.primary_muscle,
      equipment: ex.equipment,
    })),
    ...catalog.slice(0, 14).map((ex) => ({
      ref: { refType: "catalog" as const, externalId: ex.external_id },
      name: ex.name,
      muscle: ex.target_muscle,
      equipment: ex.equipment,
    })),
  ].slice(0, 15);
}
