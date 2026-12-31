import { unstable_cache } from "next/cache";
import { cache } from "react";

import { auth } from "@/lib/auth";
import { DEMO } from "@/lib/demo/flag";
import { FEATURES, parseClientAccess, type ClientAccess } from "../../../src/contracts/access/features";

/**
 * What this account can use (docs/decisions/ACCESS.md), from the same
 * `people/me` the phone reads. Only hides what is off; every function still
 * checks. Kept for 5 minutes per account so pages don't wait on it, and null
 * when unknown, which shows what a new account gets.
 */
/** `coaches`: has someone to coach, or an invite out, so the menu shows Coaching. */
export type WebAccess = { access: ClientAccess | null; admin: boolean; coaches: boolean };

const UNKNOWN: WebAccess = { access: null, admin: false, coaches: false };

export const accessTag = (userId: string) => `access:${userId}`;
/** Every account at once: a switch for everyone changed. */
export const ACCESS_TAG = "access";

export const getMyAccess = cache(async (): Promise<WebAccess> => {
  if (DEMO) return { access: { status: "active", features: [...FEATURES] }, admin: true, coaches: true };
  const { userId, getToken } = await auth();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!userId || !url || !anon) return UNKNOWN;
  const token = await getToken();
  if (!token) return UNKNOWN;
  // The token stays out of the cache key (it changes every minute); the account is the key.
  const read = unstable_cache(
    async (): Promise<WebAccess> => {
      const res = await fetch(`${url}/functions/v1/people/me`, {
        headers: { Authorization: `Bearer ${token}`, apikey: anon },
        cache: "no-store",
        signal: AbortSignal.timeout(2_500),
      });
      const body = res.ok ? ((await res.json()) as { access?: unknown; admin?: unknown; coaches?: unknown }) : null;
      const access = parseClientAccess(body?.access);
      // Thrown, so a failure is never cached.
      if (!access) throw new Error("access unavailable");
      return { access, admin: body?.admin === true, coaches: body?.coaches === true };
    },
    ["people-me", userId],
    { revalidate: 300, tags: [ACCESS_TAG, accessTag(userId)] },
  );
  return read().catch(() => UNKNOWN);
});
