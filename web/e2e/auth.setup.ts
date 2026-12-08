import { expect, test as setup } from "@playwright/test";

import { AUTH_FILE } from "./helpers";

/**
 * Signs the throwaway test user in once and saves the session, so the
 * signed-in specs reuse it instead of each driving Clerk's form (which is
 * slow and trips Clerk's new-device check when run in parallel).
 */

const EMAIL = process.env.E2E_TEST_EMAIL;
const PASSWORD = process.env.E2E_TEST_PASSWORD;

setup("sign in the test user", async ({ page }) => {
  setup.skip(!EMAIL || !PASSWORD, "needs E2E_TEST_EMAIL + E2E_TEST_PASSWORD (throwaway Clerk user)");

  await page.goto("/sign-in");
  // Exact name: a loose /continue/i also matches "Continue with Google".
  const next = page.getByRole("button", { name: "Continue", exact: true });
  await page.locator('input[name="identifier"]').fill(EMAIL!);
  await next.click();
  await page.locator('input[name="password"]').fill(PASSWORD!);
  await next.click();

  // A new browser gets Clerk's email-code check. +clerk_test addresses accept
  // Clerk's published test code, so no inbox is needed.
  const code = page.getByRole("textbox", { name: "Enter verification code" });
  const home = page.waitForURL((u) => u.pathname === "/", { timeout: 30_000 });
  const outcome = await Promise.race([home.then(() => "home" as const), code.waitFor({ timeout: 30_000 }).then(() => "code" as const)]);
  if (outcome === "code") {
    // Typing before Clerk has sent the code fails, so give it a moment.
    await page.waitForTimeout(1_500);
    await code.pressSequentially("424242");
    await home;
  }
  await expect(page.getByText(/Welcome back/)).toBeVisible({ timeout: 20_000 });
  await page.context().storageState({ path: AUTH_FILE });
});
