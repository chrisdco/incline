"use server";

import { revalidatePath } from "next/cache";

import { auth } from "@/lib/auth";
import { DEMO } from "@/lib/demo/flag";
import { DEMO_PEOPLE } from "@/lib/demo/people";
import { INVITE_ERROR_COPY, parseNewInvite, type Invite, type InviteError, type ProfileOption } from "../../../src/contracts/access/invites";

/**
 * Invitations for the owner and staff (docs/decisions/PEOPLE.md), through the
 * `people` edge function with the person's own Clerk session. The function
 * decides who may use it; a 404 there is a 404 here.
 */
export interface PeopleData {
  invites: Invite[];
  profiles: ProfileOption[];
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
  const res = await call("/admin/invites");
  if (res.status === 404 || res.status === 401) return "forbidden";
  return res.status === 200 && res.body ? (res.body as unknown as PeopleData) : null;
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
