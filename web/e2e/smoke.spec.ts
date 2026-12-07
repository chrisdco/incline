import { test } from "@playwright/test";

import { expect, needsKeys } from "./helpers";

needsKeys();

test("signed-out root shows the landing page", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Beat last time." })).toBeVisible();
});

test("sign-in page renders", async ({ page }) => {
  await page.goto("/sign-in");
  await expect(page.getByText("Sign in with the same account you use in the Incline app.")).toBeVisible();
});

test("unknown route sends a signed-out visitor to sign-in", async ({ page }) => {
  await page.goto("/no-such-route-xyz");
  await expect(page).toHaveURL(/\/sign-in/);
});
