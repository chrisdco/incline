"use server";

import { revalidatePath } from "next/cache";

import type { MemoryFact, MemoryKind } from "../../../src/contracts/ai/chat";
import { asMemoryKind, cleanMemoryText, MEMORY_MAX_FACTS, planMemoryAdd } from "../../../src/contracts/ai/memory";
import { supabaseForUser } from "./supabase";

/**
 * What Incline knows, on the web (AI-CHAT §5). Same rules as the app's
 * src/db/queries/memory.ts via contracts/ai/memory.ts. Writes bump
 * updated_at so the phone's pull (last write wins) picks them up; deletes
 * are soft (deleted_at), so they sync too and Undo can restore them.
 */

export type WebMemoryFact = Pick<MemoryFact, "id" | "kind" | "text" | "status" | "source"> & { createdAt: string };

const COLS = "id, kind, text, source, status, created_at";

export async function getMemoryFacts(): Promise<WebMemoryFact[]> {
  const { supabase, userId } = await supabaseForUser();
  const { data, error } = await supabase
    .from("coach_memory")
    .select(COLS)
    .eq("user_id", userId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(MEMORY_MAX_FACTS * 2);
  if (error) throw new Error("Could not load memory.");
  return (data ?? []).map((r: Record<string, unknown>) => ({
    id: String(r.id),
    kind: asMemoryKind(r.kind),
    text: String(r.text ?? ""),
    source: (["user", "chat", "extraction", "feedback"].includes(String(r.source)) ? r.source : "user") as MemoryFact["source"],
    status: r.status === "confirmed" ? "confirmed" : "suggested",
    createdAt: String(r.created_at ?? ""),
  }));
}

export type MemoryActionResult = { ok: true; message?: string } | { ok: false; error: string };

const done = (message?: string): MemoryActionResult => {
  revalidatePath("/memory");
  return { ok: true, message };
};

export async function addMemoryFactAction(input: { kind: MemoryKind; text: string }): Promise<MemoryActionResult> {
  const { supabase, userId } = await supabaseForUser();
  const live = await getMemoryFacts();
  const plan = planMemoryAdd(live, { text: input.text, status: "confirmed" });
  const now = new Date().toISOString();
  switch (plan.action) {
    case "empty":
      return { ok: false, error: "Write the fact first." };
    case "full":
      return { ok: false, error: "Memory is full. Remove a fact first." };
    case "exists":
      return done("Already remembered.");
    case "confirm": {
      const { error } = await supabase
        .from("coach_memory")
        .update({ status: "confirmed", updated_at: now })
        .eq("user_id", userId)
        .eq("id", plan.id);
      return error ? { ok: false, error: "Could not save; try again." } : done();
    }
    case "insert": {
      const { error } = await supabase.from("coach_memory").insert({
        id: crypto.randomUUID(),
        user_id: userId,
        kind: asMemoryKind(input.kind),
        text: plan.text,
        source: "user",
        confidence: 1,
        status: "confirmed",
        created_at: now,
        updated_at: now,
      });
      return error ? { ok: false, error: "Could not save; try again." } : done();
    }
  }
}

/** Edit text/kind, or confirm a suggestion. Editing a fact confirms it (as in the app). */
export async function updateMemoryFactAction(
  id: string,
  patch: { text?: string; kind?: MemoryKind; confirm?: boolean },
): Promise<MemoryActionResult> {
  const row: Record<string, unknown> = {};
  if (patch.text != null) {
    const text = cleanMemoryText(patch.text);
    if (!text) return { ok: false, error: "Write the fact first." };
    row.text = text;
  }
  if (patch.kind) row.kind = asMemoryKind(patch.kind);
  if (patch.confirm || row.text != null || row.kind != null) row.status = "confirmed";
  if (Object.keys(row).length === 0) return { ok: true };
  const { supabase, userId } = await supabaseForUser();
  const { error } = await supabase
    .from("coach_memory")
    .update({ ...row, updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("id", id)
    .is("deleted_at", null);
  return error ? { ok: false, error: "Could not save; try again." } : done();
}

/** Soft delete (synced); `restore` undoes it. */
async function setDeleted(ids: string[], deleted: boolean): Promise<MemoryActionResult> {
  if (ids.length === 0) return { ok: true };
  const { supabase, userId } = await supabaseForUser();
  const now = new Date().toISOString();
  const { error } = await supabase
    .from("coach_memory")
    .update({ deleted_at: deleted ? now : null, updated_at: now })
    .eq("user_id", userId)
    .in("id", ids.slice(0, MEMORY_MAX_FACTS * 2));
  return error ? { ok: false, error: "Could not update; try again." } : done();
}

export async function forgetMemoryFactsAction(ids: string[]): Promise<MemoryActionResult> {
  return setDeleted(ids, true);
}

export async function restoreMemoryFactsAction(ids: string[]): Promise<MemoryActionResult> {
  return setDeleted(ids, false);
}
