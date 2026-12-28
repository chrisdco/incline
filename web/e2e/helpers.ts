import { test as base, expect } from "@playwright/test";

/**
 * Demo mode (src/lib/demo/flag.ts): the app runs keyless with a fake
 * signed-in person, so signed-in specs run with no secrets at all.
 */
export const DEMO = !!process.env.E2E_DEMO;

/** Skip the whole file's tests when Clerk keys are absent (nothing can render). */
export function needsKeys() {
  base.beforeEach(async ({}, testInfo) => {
    testInfo.skip(
      !DEMO && !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && !process.env.E2E_BASE_URL,
      "needs Clerk publishable key",
    );
  });
}

/** Saved session of the throwaway test user (written by auth.setup.ts, gitignored). */
export const AUTH_FILE = "playwright/.auth/user.json";

export { expect };
