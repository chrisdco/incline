"use server";

import { revalidatePath, updateTag } from "next/cache";

import { accessTag } from "@/lib/access";
import { auth } from "@/lib/auth";
import { DEMO } from "@/lib/demo/flag";
import { demoCoached, demoRoutine } from "@/lib/demo/people";
import { peopleApi } from "@/lib/people-api";
import { supabaseForUser } from "@/lib/supabase";
import { COACH_LINK_COLUMNS, COACH_SCOPES, coachScopes, parseCoachLink, type CoachedPerson, type CoachInviteResult, type CoachLink, type CoachScope, type CoachView } from "../../../src/contracts/people/coach";
import type { CoachRoutine, SuggestionDraft } from "../../../src/contracts/people/suggestions";
import { isUuid } from "../../../src/contracts/people/threads";

/**
 * Coach links on the web (docs/decisions/PEOPLE.md §2): a person's own coaches
 * through RLS and the coach_* functions, and the coach's side through the
 * `people` function, which shows only what the link allows.
 */
export async function getCoachLinks(): Promise<CoachLink[] | null> {
  const { supabase, userId } = await supabaseForUser();
  const { data, error } = await supabase
    .from("relationships")
    .select(COACH_LINK_COLUMNS)
    .eq("to_user", userId)
    .eq("kind", "coach")
    .neq("status", "ended")
    .order("created_at", { ascending: false });
  return error ? null : ((data ?? []) as unknown[]).flatMap((row) => parseCoachLink(row) ?? []);
}

/** Opening the link is reading its note in the inbox. */
export async function markCoachSeenAction(id: string): Promise<void> {
  if (!isUuid(id)) return;
  const { supabase } = await supabaseForUser();
  await supabase.from("inbox_items").update({ read_at: new Date().toISOString() }).eq("kind", "coach_invite").eq("data->>link", id).is("read_at", null);
}

async function call(fn: string, id: string, args: Record<string, unknown>): Promise<{ ok: boolean }> {
  if (!isUuid(id)) return { ok: false };
  const { supabase } = await supabaseForUser();
  const { data, error } = await supabase.rpc(fn, { p_id: id, ...args });
  revalidatePath("/coach", "layout");
  revalidatePath("/settings");
  await refreshCoaching();
  return { ok: !error && data === true };
}

/** The coach's pages, and their menu: Coaching shows once there is someone (access.ts). */
async function refreshCoaching() {
  revalidatePath("/admin/people", "layout");
  revalidatePath("/coaching", "layout");
  const { userId } = await auth();
  if (userId) updateTag(accessTag(userId));
}

export async function answerCoachAction(id: string, accept: boolean, scopes: CoachScope[]): Promise<{ ok: boolean }> {
  return call("coach_answer", id, { p_accept: accept === true, p_scopes: coachScopes(scopes) });
}

/** One switch at a time, so nothing this page doesn't know about is turned off. */
export async function setCoachScopeAction(id: string, scope: CoachScope, on: boolean): Promise<{ ok: boolean }> {
  if (!COACH_SCOPES.some((s) => s.id === scope)) return { ok: false };
  return call("coach_set_scope", id, { p_scope: scope, p_on: on === true });
}

/** Either side. Also takes back an invite. */
export async function endCoachAction(id: string): Promise<{ ok: boolean }> {
  return call("coach_end", id, {});
}

/* The coach's side */

export async function inviteToCoachAction(person: string): Promise<{ ok: boolean; note: string }> {
  const res = await peopleApi(`/admin/people/${encodeURIComponent(person)}/coach`, { method: "POST" });
  await refreshCoaching();
  if (res.status === 200) {
    const result = res.body?.result as CoachInviteResult;
    if (result === "wait") return { ok: false, note: "They said no or ended it in the last week. You can ask again after that." };
    return { ok: true, note: result === "open" ? "Already asked." : "Asked. It's in their inbox." };
  }
  return { ok: false, note: res.body?.error === "no_name" ? "Add your name in Settings first, so they know who is asking." : "Couldn't ask. Try again." };
}

/** Everyone this person coaches or has asked. null: couldn't load. */
export async function getCoached(): Promise<CoachedPerson[] | null> {
  if (DEMO) return DEMO === "empty" ? [] : demoCoached();
  const res = await peopleApi("/coach");
  if (res.status === 404) return [];
  return res.status === 200 ? (res.body?.people as CoachedPerson[]) : null;
}

/** null: couldn't load. "gone": not coached by this person (any more). */
export async function getCoachView(person: string): Promise<CoachView | "gone" | null> {
  if (DEMO) return demoCoached().find((p) => p.person === person && p.status === "active") ?? "gone";
  const res = await peopleApi(`/coach/${encodeURIComponent(person)}`);
  if (res.status === 404) return "gone";
  return res.status === 200 ? (res.body as unknown as CoachView) : null;
}

/** One of their routines, to suggest changes to. null: couldn't load. "gone": deleted, or no longer allowed. */
export async function getCoachRoutine(person: string, routine: string): Promise<CoachRoutine | "gone" | null> {
  if (!isUuid(routine)) return "gone";
  if (DEMO) return demoRoutine(routine) ?? "gone";
  const res = await peopleApi(`/coach/${encodeURIComponent(person)}/routines/${routine}`);
  if (res.status === 404) return "gone";
  return res.status === 200 ? (res.body?.routine as CoachRoutine) : null;
}

const NOT_SENT: Record<string, string> = {
  closed: "They stopped letting you suggest changes.",
  gone: "They deleted this routine, so there is nothing to change.",
  limit: "That's a lot of suggestions for one day. Try again tomorrow.",
  same: "Nothing would change. Change something first.",
};

/** null: sent. Otherwise what to tell the coach; their work stays on the page. */
export async function suggestChangesAction(person: string, routine: string, draft: SuggestionDraft): Promise<string | null> {
  if (!isUuid(routine)) return NOT_SENT.gone;
  const res = await peopleApi(`/coach/${encodeURIComponent(person)}/routines/${routine}`, { method: "POST", body: JSON.stringify(draft) });
  if (res.status === 404) return NOT_SENT.closed;
  const result = res.status === 200 ? String(res.body?.result) : "";
  if (result === "sent") {
    revalidatePath("/coaching", "layout");
    return null;
  }
  return NOT_SENT[result] ?? "Couldn't send it. Your changes are still here; try again.";
}

/** Only while it is open: what they applied is theirs. */
export async function takeBackSuggestionAction(id: string): Promise<{ ok: boolean }> {
  if (!isUuid(id)) return { ok: false };
  const { supabase } = await supabaseForUser();
  const { data, error } = await supabase.rpc("coach_suggestion_withdraw", { p_id: id });
  revalidatePath("/coaching", "layout");
  return { ok: !error && data === true };
}
