"use server";

import { revalidatePath, updateTag } from "next/cache";

import { ACCESS_TAG, accessTag } from "@/lib/access";
import { auth } from "@/lib/auth";
import { DEMO } from "@/lib/demo/flag";
import { DEMO_PEOPLE } from "@/lib/demo/people";
import { INVITE_ERROR_COPY, parseNewInvite, type Invite, type InviteError, type ProfileOption } from "../../../src/contracts/access/invites";
import type { FeatureKey } from "../../../src/contracts/access/features";
import { isSwitchable, parsePersonEdit, type Person, type PersonEdit } from "../../../src/contracts/access/people";

/**
 * People and invitations for the owner and staff (docs/decisions/PEOPLE.md), through the
 * `people` edge function with the person's own Clerk session. The function
 * decides who may use it; a 404 there is a 404 here.
 */
export interface PeopleData {
  invites: Invite[];
  profiles: ProfileOption[];
  people: Person[];
  /** Features switched off for everyone. */
  switchedOff: FeatureKey[];
  /** Only the owner flips switches for everyone. */
  owner: boolean;
}

async function call(path: string, init: RequestInit = {}): Promise<{ status: number; body: Record<string, unknown> | null }> {
  const { userId, getToken } = await auth();
  const token = userId ? await getToken() : null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!token || !url || !anon) return { status: 401, body: null };
  try {
    const res = await fetch(`${url}/functions/v1/people${path}`, {
      ...init,
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}`, apikey: anon, "Content-Type": "application/json" },
    });
    return { status: res.status, body: (await res.json().catch(() => null)) as Record<string, unknown> | null };
  } catch {
    return { status: 0, body: null };
  }
}

/** null: couldn't load. "forbidden": not owner or staff (the page shows 404). */
export async function getPeople(): Promise<PeopleData | "forbidden" | null> {
  if (DEMO) return DEMO === "empty" ? { ...DEMO_PEOPLE, invites: [] } : DEMO_PEOPLE;
  const [people, invites] = await Promise.all([call("/admin/people"), call("/admin/invites")]);
  if (people.status === 404 || people.status === 401) return "forbidden";
  if (people.status !== 200 || invites.status !== 200) return null;
  return { ...invites.body, ...people.body } as unknown as PeopleData;
}

export async function savePersonAction(id: string, edit: PersonEdit): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!parsePersonEdit(edit)) return { ok: false, error: "Couldn't save that. Reload and try again." };
  const res = await call(`/admin/people/${encodeURIComponent(id)}`, { method: "POST", body: JSON.stringify(edit) });
  if (res.status !== 200) return { ok: false, error: res.status === 403 ? "You can't change this account." : "Couldn't save. Try again." };
  updateTag(accessTag(id));
  revalidatePath("/admin/people", "layout");
  return { ok: true };
}

export async function setSwitchAction(key: FeatureKey, off: boolean): Promise<{ ok: boolean }> {
  if (!isSwitchable(key)) return { ok: false };
  const res = await call("/admin/switches", { method: "POST", body: JSON.stringify({ key, off }) });
  if (res.status !== 200) return { ok: false };
  updateTag(ACCESS_TAG);
  revalidatePath("/admin/people", "layout");
  return { ok: true };
}

export type InviteResult = { ok: true; invite: Invite } | { ok: false; error: string };

export async function sendInviteAction(email: string, profileId: string): Promise<InviteResult> {
  if (!parseNewInvite({ email, profile_id: profileId })) return { ok: false, error: INVITE_ERROR_COPY.invalid };
  const res = await call("/admin/invites", { method: "POST", body: JSON.stringify({ email, profile_id: profileId }) });
  if (res.status === 200 && res.body?.invite) {
    revalidatePath("/admin/people");
    return { ok: true, invite: res.body.invite as Invite };
  }
  return { ok: false, error: INVITE_ERROR_COPY[res.body?.error as InviteError] ?? INVITE_ERROR_COPY.unavailable };
}

export async function cancelInviteAction(id: string): Promise<{ ok: boolean }> {
  const res = await call(`/admin/invites/${encodeURIComponent(id)}/revoke`, { method: "POST" });
  revalidatePath("/admin/people");
  return { ok: res.status === 200 };
}
