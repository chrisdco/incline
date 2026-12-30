"use server";

import { revalidatePath } from "next/cache";

import { supabaseForUser } from "@/lib/supabase";
import {
  FOLLOW_REFUSAL,
  parsePeople,
  parsePersonPage,
  parseSharedWorkouts,
  parseSocialMe,
  REPORT_REASONS,
  routeHandle,
  SOCIAL_LIMITS,
  type FollowResult,
  type PeopleList,
  type Person,
  type PersonPage,
  type SharedWorkout,
  type SocialMe,
} from "../../../src/contracts/social/people";

/**
 * Friends on the web (docs/decisions/FRIENDS.md): the same social_* functions
 * as the app, with the person's own token. The server decides who sees what.
 */
export type Reply = { ok: boolean; note?: string };
const FAILED: Reply = { ok: false, note: "Nothing changed. Try again." };

async function rpc(fn: string, args: Record<string, unknown> = {}): Promise<{ data: unknown; failed: boolean }> {
  const { supabase } = await supabaseForUser();
  const { data, error } = await supabase.rpc(fn, args);
  return { data, failed: !!error };
}

/** null: couldn't load. */
export async function getSocialMe(): Promise<SocialMe | null> {
  return parseSocialMe((await rpc("social_me")).data);
}

export async function searchPeople(q: string): Promise<Person[] | null> {
  const { data, failed } = await rpc("social_search", { p_q: q.slice(0, 40) });
  return failed ? null : parsePeople(data);
}

export async function getPeople(kind: PeopleList): Promise<Person[] | null> {
  const { data, failed } = await rpc("social_list", { p_kind: kind });
  return failed ? null : parsePeople(data);
}

/** `failed` is a connection problem; no person means no such person, or not for me. */
export async function getPerson(handle: string): Promise<{ person: PersonPage | null; failed: boolean }> {
  const { data, failed } = await rpc("social_person", { p_handle: handle });
  return { person: parsePersonPage(data), failed };
}

export async function getSharedWorkouts(handle: string, before: string | null): Promise<SharedWorkout[] | null> {
  const { data, failed } = await rpc("social_workouts", { p_handle: handle, p_before: before, p_limit: SOCIAL_LIMITS.page });
  return failed ? null : parseSharedWorkouts(data);
}

async function change(fn: string, args: Record<string, unknown>): Promise<unknown> {
  const { data, failed } = await rpc(fn, args);
  revalidatePath("/people", "layout");
  revalidatePath("/profile");
  return failed ? null : data;
}

export async function setFriendsAction(patch: { on?: boolean; findable?: boolean; shareOlder?: boolean }): Promise<Reply> {
  const flag = (v: unknown) => (typeof v === "boolean" ? v : null);
  const me = parseSocialMe(await change("social_set", { p_on: flag(patch.on), p_findable: flag(patch.findable), p_share_older: flag(patch.shareOlder) }));
  return me && (patch.on !== true || me.on) ? { ok: true } : FAILED;
}

export async function followAction(handle: string): Promise<Reply> {
  const h = routeHandle(handle);
  const answer = h ? ((await change("social_follow", { p_handle: h })) as FollowResult | null) : null;
  if (answer === "following" || answer === "requested") return { ok: true };
  return answer && answer in FOLLOW_REFUSAL ? { ok: false, note: FOLLOW_REFUSAL[answer] } : FAILED;
}

const ACTS = {
  unfollow: "social_unfollow",
  accept: "social_answer",
  decline: "social_answer",
  remove: "social_remove_follower",
  block: "social_block",
  unblock: "social_unblock",
} as const;

export async function personAction(handle: string, act: keyof typeof ACTS): Promise<Reply> {
  const h = routeHandle(handle);
  if (!h || !Object.hasOwn(ACTS, act)) return FAILED;
  const answer = act === "accept" || act === "decline" ? { p_accept: act === "accept" } : {};
  return (await change(ACTS[act], { p_handle: h, ...answer })) === true ? { ok: true } : FAILED;
}

export async function reportAction(handle: string, reason: string, note: string): Promise<Reply> {
  const h = routeHandle(handle);
  if (!h || !REPORT_REASONS.some((r) => r.id === reason)) return FAILED;
  return (await change("social_report", { p_handle: h, p_reason: reason, p_note: String(note).slice(0, 500) })) === true ? { ok: true } : FAILED;
}
