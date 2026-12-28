import { auth as clerkAuth } from "@clerk/nextjs/server";

import { DEMO, DEMO_USER_ID } from "./demo/flag";

/** Clerk's server `auth()`, or the demo person in demo mode (lib/demo/flag.ts). */
export async function auth(): Promise<{ userId: string | null; getToken: () => Promise<string | null> }> {
  if (DEMO) return { userId: DEMO_USER_ID, getToken: async () => null };
  const a = await clerkAuth();
  return { userId: a.userId, getToken: () => a.getToken() };
}
