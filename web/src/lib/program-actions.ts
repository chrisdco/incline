"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { supabaseForUser } from "./supabase";
import { diffProgramSlots, parseProgramForm, type StoredProgramSlot } from "../../../src/contracts/plans/program-form";
import { dayOf, NO_ADJUSTMENTS, sanitizeAdjustments, withDismissed, withKeepDates, withLight, withPickUp, withPostpone, withRestore, withSkip, type PlanAdjustments } from "../../../src/contracts/plans/plan-shift";
import { localToday } from "./viewer-day";

export type SaveProgramResult = { ok: true; id: string } | { ok: false; error: string };

const ProgramId = z.uuid();

function refresh(id: string) {
  revalidatePath("/programs");
  revalidatePath(`/programs/${id}`);
  revalidatePath("/");
}

/**
 * Saves a program edited on the web: the same rows the app syncs (user_programs
 * + user_program_workouts), stamped with the server clock so the phone pulls
 * them on its next sync. Unchanged slots aren't written; removed ones are
 * soft-deleted. `id` null creates a program.
 */
export async function saveProgramAction(id: string | null, input: unknown): Promise<SaveProgramResult> {
  const parsed = parseProgramForm(input);
  if (!parsed.ok) return parsed;
  const form = parsed.value;
  if (id !== null && !ProgramId.safeParse(id).success) return { ok: false, error: "That program doesn't exist." };

  const { supabase, userId } = await supabaseForUser();
  const now = new Date().toISOString();

  // Every custom routine a slot names must be yours and not deleted.
  const routineIds = [...new Set(form.slots.flatMap((s) => (s.ref.refType === "custom" ? [s.ref.userTemplateId] : [])))];
  if (routineIds.length) {
    const { data, error } = await supabase.from("user_templates").select("id").eq("user_id", userId).is("deleted_at", null).in("id", routineIds);
    if (error) return { ok: false, error: "Couldn't check your routines. Nothing was saved." };
    const live = new Set((data ?? []).map((r: { id: string }) => r.id));
    if (routineIds.some((r) => !live.has(r))) return { ok: false, error: "A routine in this program was deleted, maybe on your phone. Remove it and save again." };
  }

  let programId = id;
  let stored: StoredProgramSlot[] = [];
  if (programId) {
    const [progRes, slotsRes] = await Promise.all([
      supabase.from("user_programs").select("id").eq("id", programId).eq("user_id", userId).is("deleted_at", null).maybeSingle(),
      supabase
        .from("user_program_workouts")
        .select("id,ref_type,user_template_id,seed_template_id,week,day,sort_order")
        .eq("program_id", programId)
        .eq("user_id", userId)
        .is("deleted_at", null),
    ]);
    if (progRes.error || slotsRes.error) return { ok: false, error: "Couldn't reach your program. Nothing was saved. Try again." };
    if (!progRes.data) return { ok: false, error: "That program was deleted, maybe on your phone. Nothing was saved." };
    stored = (slotsRes.data ?? []) as StoredProgramSlot[];
    const { error } = await supabase
      .from("user_programs")
      .update({ name: form.name, description: form.description, weeks: form.weeks, updated_at: now })
      .eq("id", programId)
      .eq("user_id", userId);
    if (error) return { ok: false, error: "Couldn't save. Check your connection and try again." };
  } else {
    programId = randomUUID();
    const { error } = await supabase.from("user_programs").insert({
      id: programId,
      user_id: userId,
      name: form.name,
      description: form.description,
      weeks: form.weeks,
      created_at: now,
      updated_at: now,
    });
    if (error) return { ok: false, error: "Couldn't create the program. Check your connection and try again." };
  }

  const { upserts, removedIds } = diffProgramSlots(stored, form.slots, () => randomUUID());
  if (upserts.length > 0) {
    const { error } = await supabase
      .from("user_program_workouts")
      .upsert(upserts.map(({ isNew, ...row }) => ({ ...row, user_id: userId, program_id: programId, updated_at: now, deleted_at: null })));
    if (error) return { ok: false, error: "Saved the name, but not the workouts. Try again." };
  }
  if (removedIds.length > 0) {
    const { error } = await supabase
      .from("user_program_workouts")
      .update({ deleted_at: now, updated_at: now })
      .in("id", removedIds)
      .eq("user_id", userId);
    if (error) return { ok: false, error: "Saved, but removed workouts are still there. Try again." };
  }

  refresh(programId);
  return { ok: true, id: programId };
}

/** Soft delete; stops it first if it's the active program, so the phone doesn't point at nothing. */
export async function deleteProgramAction(id: string): Promise<SaveProgramResult> {
  if (!ProgramId.safeParse(id).success) return { ok: false, error: "That program doesn't exist." };
  const { supabase, userId } = await supabaseForUser();
  const now = new Date().toISOString();
  const { data: active, error: activeError } = await supabase.from("user_active_program").select("custom_program_id").eq("user_id", userId).is("deleted_at", null).maybeSingle();
  // Not knowing if it is the active one is not "it isn't": deleting then would leave the phone on a plan that is gone.
  if (activeError) return { ok: false, error: "Couldn't reach your program. Nothing was deleted. Try again." };
  if ((active as { custom_program_id: string | null } | null)?.custom_program_id === id) {
    const stopped = await stopActive(userId, now);
    if (!stopped) return { ok: false, error: "Couldn't stop this program first. Nothing was deleted." };
  }
  const { error } = await supabase.from("user_programs").update({ deleted_at: now, updated_at: now }).eq("id", id).eq("user_id", userId).is("deleted_at", null);
  if (error) return { ok: false, error: "Couldn't delete. Try again." };
  await supabase.from("user_program_workouts").update({ deleted_at: now, updated_at: now }).eq("program_id", id).eq("user_id", userId).is("deleted_at", null);
  refresh(id);
  return { ok: true, id };
}

async function stopActive(userId: string, now: string): Promise<boolean> {
  const { supabase } = await supabaseForUser();
  // Same shape the app pushes when it clears the active program: nulls plus a tombstone.
  const { error } = await supabase
    .from("user_active_program")
    .upsert({ user_id: userId, custom_program_id: null, seed_program_id: null, started_at: null, updated_at: now, deleted_at: now });
  return !error;
}

const Ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/**
 * Start or stop the active plan. `startsOn` (YYYY-MM-DD, today or up to a week
 * ahead) lets weeks run from a chosen day. The phone picks it up on its next sync.
 */
export async function setActiveProgramAction(id: string | null, startsOn?: string): Promise<SaveProgramResult> {
  const { supabase, userId } = await supabaseForUser();
  const now = new Date().toISOString();
  if (id === null) {
    if (!(await stopActive(userId, now))) return { ok: false, error: "Couldn't stop the program. Try again." };
    revalidatePath("/programs", "layout");
    revalidatePath("/");
    return { ok: true, id: "" };
  }
  if (!ProgramId.safeParse(id).success) return { ok: false, error: "That program doesn't exist." };
  const { data: prog, error: progError } = await supabase.from("user_programs").select("id").eq("id", id).eq("user_id", userId).is("deleted_at", null).maybeSingle();
  if (progError) return { ok: false, error: "Couldn't reach your program. Try again." };
  if (!prog) return { ok: false, error: "That program was deleted, maybe on your phone." };
  const today = await localToday();
  const day = startsOn && Ymd.safeParse(startsOn).success ? startsOn : today.ymd;
  const ahead = dayOf(day) - dayOf(today.ymd);
  if (ahead < 0 || ahead > 7) return { ok: false, error: "Pick a start day this coming week." };
  // started_at for older phones: the chosen day at noon UTC lands on that date in most zones.
  const startAt = ahead === 0 ? now : `${day}T12:00:00.000Z`;
  const { error } = await supabase
    .from("user_active_program")
    .upsert({
      user_id: userId,
      custom_program_id: id,
      seed_program_id: null,
      started_at: startAt,
      starts_on: day,
      adjustments: NO_ADJUSTMENTS,
      updated_at: now,
      deleted_at: null,
    });
  if (error) return { ok: false, error: "Couldn't start the program. Try again." };
  refresh(id);
  return { ok: true, id };
}

const AdjustOp = z.enum(["not_today", "skip", "restore", "keep_dates", "pause_on_miss", "pick_up"]);
const SessionKey = z.string().regex(/^\d{4}-\d{2}-\d{2}#\d{1,2}$/);

/**
 * Change this week's plan the way the app does (contracts/plans/plan-shift):
 * not today, skip, put back, keep dates, pick up after a break. Writes the
 * active row's adjustments; the phone pulls them on its next sync.
 */
export async function adjustPlanAction(op: string, key?: string, awaySince?: string): Promise<SaveProgramResult> {
  const parsedOp = AdjustOp.safeParse(op);
  if (!parsedOp.success) return { ok: false, error: "Unknown change." };
  if ((op === "not_today" || op === "skip" || op === "restore") && !SessionKey.safeParse(key).success) return { ok: false, error: "That session isn't in this week." };
  if (op === "pick_up" && !Ymd.safeParse(awaySince).success) return { ok: false, error: "Nothing to pick up." };
  const { supabase, userId } = await supabaseForUser();
  const { data, error: readError } = await supabase.from("user_active_program").select("custom_program_id, adjustments").eq("user_id", userId).is("deleted_at", null).maybeSingle();
  if (readError) return { ok: false, error: "Couldn't reach your plan. Nothing was changed. Try again." };
  const row = data as { custom_program_id: string | null; adjustments: unknown } | null;
  if (!row?.custom_program_id) return { ok: false, error: "No active plan." };
  const today = dayOf((await localToday()).ymd);
  const a = sanitizeAdjustments(row.adjustments);
  const next =
    parsedOp.data === "not_today" ? withPostpone(a, key!, today)
    : parsedOp.data === "skip" ? withSkip(a, key!, today)
    : parsedOp.data === "restore" ? withRestore(a, key!, today)
    : parsedOp.data === "keep_dates" ? withKeepDates(a, true)
    : parsedOp.data === "pause_on_miss" ? withKeepDates(a, false)
    : withPickUp(a, dayOf(awaySince!));
  const { error } = await supabase
    .from("user_active_program")
    .update({ adjustments: next, updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .is("deleted_at", null);
  if (error) return { ok: false, error: "Couldn't change the plan. Try again." };
  refresh(row.custom_program_id);
  return { ok: true, id: row.custom_program_id };
}

/**
 * Plan suggestions on the web (contracts/plans/plan-adapt): run sessions
 * lighter, back to normal, or hide a suggestion. Same adjustments the app
 * writes; the phone applies "lighter" when it starts the session.
 */
export async function planSuggestionAction(op: "light_on" | "light_off" | "dismiss", keysOrId: string[]): Promise<SaveProgramResult> {
  if (op === "dismiss" ? !(keysOrId.length === 1 && keysOrId[0]!.length <= 60) : !keysOrId.length || keysOrId.length > 14 || !keysOrId.every((k) => SessionKey.safeParse(k).success)) {
    return { ok: false, error: "That suggestion has changed. Reload the page." };
  }
  return updateAdjustments((a) => (op === "dismiss" ? withDismissed(a, keysOrId[0]!) : withLight(a, keysOrId, op === "light_on")));
}

async function updateAdjustments(change: (a: PlanAdjustments) => PlanAdjustments): Promise<SaveProgramResult> {
  const { supabase, userId } = await supabaseForUser();
  const { data, error: readError } = await supabase.from("user_active_program").select("custom_program_id, adjustments").eq("user_id", userId).is("deleted_at", null).maybeSingle();
  if (readError) return { ok: false, error: "Couldn't reach your plan. Nothing was changed. Try again." };
  const row = data as { custom_program_id: string | null; adjustments: unknown } | null;
  if (!row?.custom_program_id) return { ok: false, error: "No active plan." };
  const { error } = await supabase
    .from("user_active_program")
    .update({ adjustments: change(sanitizeAdjustments(row.adjustments)), updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .is("deleted_at", null);
  if (error) return { ok: false, error: "Couldn't change the plan. Try again." };
  refresh(row.custom_program_id);
  return { ok: true, id: row.custom_program_id };
}
