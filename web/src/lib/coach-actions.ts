"use server";

import { revalidatePath } from "next/cache";

import { DEMO } from "@/lib/demo/flag";
import { DEMO_COACH_VIEW } from "@/lib/demo/people";
import { peopleApi } from "@/lib/people-api";
import { supabaseForUser } from "@/lib/supabase";
import { COACH_LINK_COLUMNS, coachScopes, parseCoachLink, type CoachInviteResult, type CoachLink, type CoachScope, type CoachView } from "../../../src/contracts/people/coach";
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
  revalidatePath("/admin/people", "layout");
  return { ok: !error && data === true };
}

export async function answerCoachAction(id: string, accept: boolean, scopes: CoachScope[]): Promise<{ ok: boolean }> {
  return call("coach_answer", id, { p_accept: accept === true, p_scopes: coachScopes(scopes) });
}

export async function setCoachScopesAction(id: string, scopes: CoachScope[]): Promise<{ ok: boolean }> {
  return call("coach_set_scopes", id, { p_scopes: coachScopes(scopes) });
}

/** Either side. Also takes back an invite. */
export async function endCoachAction(id: string): Promise<{ ok: boolean }> {
  return call("coach_end", id, {});
}

/* The coach's side */

export async function inviteToCoachAction(person: string): Promise<{ ok: boolean; note: string }> {
  const res = await peopleApi(`/admin/people/${encodeURIComponent(person)}/coach`, { method: "POST" });
  revalidatePath("/admin/people", "layout");
  if (res.status === 200) {
    const result = res.body?.result as CoachInviteResult;
    if (result === "wait") return { ok: false, note: "They said no or ended it in the last week. You can ask again after that." };
    return { ok: true, note: result === "open" ? "Already asked." : "Asked. It's in their inbox." };
  }
  return { ok: false, note: res.body?.error === "no_name" ? "Add your name in Settings first, so they know who is asking." : "Couldn't ask. Try again." };
}

/** null: couldn't load. */
export async function getCoachView(person: string): Promise<CoachView | null> {
  if (DEMO) return DEMO_COACH_VIEW;
  const res = await peopleApi(`/coach/${encodeURIComponent(person)}`);
  if (res.status === 404) return { training: null, friction: null };
  return res.status === 200 ? (res.body as unknown as CoachView) : null;
}
