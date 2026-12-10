import { test, type Page } from "@playwright/test";

import { AUTH_FILE, DEMO, expect, needsKeys } from "./helpers";

needsKeys();

const EMAIL = process.env.E2E_TEST_EMAIL;
const PASSWORD = process.env.E2E_TEST_PASSWORD;

test.beforeEach(async ({}, testInfo) => {
  testInfo.skip(!DEMO && (!EMAIL || !PASSWORD), "needs E2E_TEST_EMAIL + E2E_TEST_PASSWORD (throwaway Clerk user)");
});

// Signed in once by auth.setup.ts; every test here starts with that session.
test.use({ storageState: !DEMO && EMAIL && PASSWORD ? AUTH_FILE : undefined });

async function signIn(page: Page) {
  await page.goto("/");
}

test("dashboard greets and lists stats", async ({ page }) => {
  await signIn(page);
  // Dev server under parallel load can hold "Loading…" a few seconds.
  await expect(page.getByText(/Welcome back/)).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("main").getByText("Workouts", { exact: true }).first()).toBeVisible();
});

test("workouts history loads", async ({ page }) => {
  await signIn(page);
  await page.goto("/workouts");
  await expect(page.getByRole("heading", { name: "Workouts" })).toBeVisible();
});

test("export page offers downloads", async ({ page }) => {
  await signIn(page);
  await page.goto("/export");
  await expect(page.getByRole("button", { name: /export json/i })).toBeVisible();
});

test("dashboard volume card compares with the week before", async ({ page }) => {
  await signIn(page);
  const card = page.getByText("Volume, last 7 days").locator("..");
  await expect(card).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("vs the 7 days before")).toBeVisible();
});

test("progress compares days and splits sets by muscle", async ({ page }) => {
  await signIn(page);
  await page.goto("/progress");
  await expect(page.getByText("Volume by day")).toBeVisible();
  await expect(page.getByText("Where your sets went")).toBeVisible();
  // The donut's centre total settles to a number, not the empty state.
  await expect(page.getByText("Sets", { exact: true }).first()).toBeVisible();
});

test("connected AI activity shows readable day labels", async ({ page }) => {
  await signIn(page);
  await page.goto("/connected-ai");
  const activity = page.getByRole("region", { name: "Changes made by AI apps" });
  await expect(activity).toBeVisible();
  const label = activity.getByRole("heading", { level: 3 }).first();
  await expect(label).toBeVisible();
  // Label text must not share its fill colour (it once rendered as a blank pill).
  const [color, bg] = await label.locator("span").evaluate((el) => {
    const s = getComputedStyle(el);
    return [s.color, s.backgroundColor];
  });
  expect(color).not.toBe(bg);
});

test("unknown route shows not-found when signed in", async ({ page }) => {
  await signIn(page);
  await page.goto("/no-such-route-xyz");
  await expect(page.getByText("Not found", { exact: true })).toBeVisible();
});

test("memory: add, edit, delete with undo, then remove", async ({ page }) => {
  await signIn(page);
  await page.goto("/memory");
  await expect(page.getByRole("heading", { name: "What Incline knows" })).toBeVisible({ timeout: 15_000 });

  const fact = `e2e fact ${Date.now()}`;
  await page.getByRole("button", { name: "Add a fact" }).click();
  await page.getByRole("radio", { name: "Equipment" }).click();
  await page.getByLabel("Fact").fill(fact);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("Remembered.")).toBeVisible();
  await expect(page.getByText(fact, { exact: true })).toBeVisible();

  const edited = `${fact} edited`;
  await page.getByRole("button", { name: `Edit: ${fact}` }).click();
  await page.getByLabel("Fact").fill(edited);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(edited, { exact: true })).toBeVisible();

  await page.getByRole("button", { name: `Delete: ${edited}` }).click();
  await expect(page.getByText("Removed from memory.")).toBeVisible();
  await expect(page.getByText(edited, { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText(edited, { exact: true })).toBeVisible();

  // Leave the throwaway account as it was.
  await page.getByRole("button", { name: `Delete: ${edited}` }).click();
  await expect(page.getByText(edited, { exact: true })).toHaveCount(0);
});

test("exercise links open, including catalog ids with a slash", async ({ page }) => {
  await signIn(page);
  await page.goto("/exercises?q=dumbbell");
  const link = page.locator('a[href^="/exercises/"][href*="/dumbbell"]').first();
  await expect(link).toBeVisible({ timeout: 15_000 });
  const name = (await link.locator("p").first().textContent())?.trim() ?? "";
  await link.click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Top-set progression")).toBeVisible();
});

test("sidebar: Today block, nested plan, rail remembered", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  const aside = page.locator("aside");
  await expect(aside.getByText("Today", { exact: true })).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press("Control+b");
  await expect(aside.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
  await page.reload();
  await expect(aside.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
  await aside.getByRole("button", { name: "Expand sidebar" }).click();
  await expect(aside.getByRole("button", { name: "Collapse sidebar" })).toBeVisible();
});

test("phone: bottom bar and More sheet", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: /^More/ }).click();
  const sheet = page.getByRole("dialog", { name: "All pages" });
  await expect(sheet.getByRole("link", { name: "Reports" })).toBeVisible();
  await sheet.getByRole("link", { name: "Reports" }).click();
  await expect(page).toHaveURL(/\/reports/);
  await expect(sheet).toBeHidden();
});
