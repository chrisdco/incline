import { test as base, expect } from "@playwright/test";

/** Skip the whole file's tests when Clerk keys are absent (nothing can render). */
export function needsKeys() {
  base.beforeEach(async ({}, testInfo) => {
    testInfo.skip(
      !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && !process.env.E2E_BASE_URL,
      "needs Clerk publishable key",
    );
  });
}

/** Saved session of the throwaway test user (written by auth.setup.ts, gitignored). */
export const AUTH_FILE = "playwright/.auth/user.json";

export { expect };
