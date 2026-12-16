import { expect, test } from "@playwright/test";

/**
 * Moving around answers at once (docs/design/WEB-PASS.md "Instant
 * navigation"). Runs on the production demo build: `next dev` never loads
 * pages ahead.  E2E_DEMO=full npx playwright test instant-nav --project=chromium --no-deps
 */
test.skip(!process.env.E2E_DEMO, "needs the demo build");
test.use({ viewport: { width: 1280, height: 900 } });

const side = (page: import("@playwright/test").Page, name: string) => page.locator("aside").getByRole("link", { name, exact: true });

test("aiming at a link loads its page, so the click needs no server", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await side(page, "Reports").hover();
  await page.waitForTimeout(1500);
  // From here the server is out of reach: whatever shows was loaded before the click.
  await page.route("**/reports*", (r) => r.abort());
  await side(page, "Reports").click();
  await expect(page).toHaveURL(/\/reports$/);
  await expect(page.locator("#main h1")).toBeVisible();
  await expect(page.getByLabel("Loading…")).toHaveCount(0);
});

test("a click on a slow connection moves the highlight and shows the outline", async ({ page }) => {
  // Every page request is slow, the ones made ahead included.
  await page.route(
    (url) => url.pathname === "/workouts",
    async (r) => {
      await new Promise((done) => setTimeout(done, 3000));
      await r.continue();
    },
  );
  await page.goto("/");
  const link = side(page, "Workouts");
  await link.click();
  await expect(link).toHaveAttribute("aria-current", "page", { timeout: 1000 });
  await expect(page.getByLabel("Loading…")).toBeVisible({ timeout: 1000 });
  await expect(page.locator("#main h1")).toHaveText(/Workouts/, { timeout: 10_000 });
});
