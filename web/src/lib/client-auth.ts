"use client";

import { useAuth as useClerkAuth, useUser as useClerkUser } from "@clerk/nextjs";

import { DEMO, DEMO_NAME, DEMO_USER_ID } from "./demo/flag";

/**
 * Clerk's client hooks, or demo stand-ins (lib/demo/flag.ts). DEMO is a
 * build-time constant, so each build always calls the same hook.
 */
function useDemoAuth() {
  return { userId: DEMO_USER_ID, getToken: async () => null as string | null };
}
function useDemoUser() {
  const [firstName, lastName] = DEMO_NAME.split(" ");
  return { user: { firstName, fullName: DEMO_NAME, username: null as string | null, lastName } };
}

export const useAuth: () => { userId: string | null | undefined; getToken: () => Promise<string | null> } = DEMO ? useDemoAuth : useClerkAuth;
export const useUser: () => { user: { firstName?: string | null; fullName?: string | null; username?: string | null } | null | undefined } = DEMO
  ? useDemoUser
  : useClerkUser;
