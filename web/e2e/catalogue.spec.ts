import path from "node:path";

import { test, type Page } from "@playwright/test";

import { AUTH_FILE, expect, needsKeys } from "./helpers";

/**
 * Screen catalogue (docs/design/FLOWS.md): every signed-in page at desktop
 * and phone width, light and dark. Always checks each page renders with the
 * shell and no console errors; with CATALOGUE=1 it also writes the shots to
 * docs/design/screens/web/ so they can be compared before and after a change.
 *
 *   CATALOGUE=1 E2E_BASE_URL=<preview url> pnpm exec playwright test catalogue
 */
needsKeys();

const EMAIL = process.env.E2E_TEST_EMAIL;
const PASSWORD = process.env.E2E_TEST_PASSWORD;
const WRITE = process.env.CATALOGUE === "1";
const OUT = path.resolve(process.cwd(), "../docs/design/screens/web");

test.beforeEach(async ({}, testInfo) => {
  testInfo.skip(!EMAIL || !PASSWORD, "needs E2E_TEST_EMAIL + E2E_TEST_PASSWORD (throwaway Clerk user)");
});
test.use({ storageState: EMAIL && PASSWORD ? AUTH_FILE : undefined });

/** One row per page; flows in FLOWS.md name these slugs. */
const SCREENS = [
  { slug: "home", path: "/" },
  { slug: "ask", path: "/ask" },
  { slug: "plans", path: "/programs" },
  { slug: "plan-new", path: "/programs/new" },
  { slug: "routines", path: "/routines" },
  { slug: "routine-new", path: "/routines/new" },
  { slug: "workouts", path: "/workouts" },
  { slug: "exercises", path: "/exercises" },
  { slug: "progress", path: "/progress" },
  { slug: "body", path: "/measurements" },
  { slug: "reports", path: "/reports" },
  { slug: "inbox", path: "/inbox" },
  { slug: "settings", path: "/settings" },
  { slug: "profile", path: "/profile" },
  { slug: "import", path: "/import" },
  { slug: "export", path: "/export" },
  { slug: "connected-ai", path: "/connected-ai" },
  { slug: "memory", path: "/memory" },
  { slug: "changelog", path: "/changelog" },
] as const;

const VIEWPORTS = [
  { name: "desktop", width: 1280, height: 800 },
  { name: "phone", width: 390, height: 844 },
] as const;

async function settle(page: Page) {
  await page.waitForLoadState("networkidle").catch(() => undefined);
  // Streaming sections replace their skeletons; give them a beat.
  await expect(page.locator('[role="status"][aria-label="Loading…"]')).toHaveCount(0, { timeout: 15_000 }).catch(() => undefined);
}

for (const vp of VIEWPORTS) {
  for (const scheme of ["light", "dark"] as const) {
    test.describe(`${vp.name} ${scheme}`, () => {
      test.use({ viewport: { width: vp.width, height: vp.height }, colorScheme: scheme });
      for (const screen of SCREENS) {
        test(screen.slug, async ({ page }) => {
          const errors: string[] = [];
          page.on("pageerror", (e) => errors.push(e.message));
          await page.goto(screen.path);
          await settle(page);
          await expect(page.locator("main#main")).toBeVisible();
          // The shell is there at every width: sidebar on desktop, bottom bar on phone.
          await expect(page.getByRole("navigation", { name: "Main" }).filter({ visible: true }).first()).toBeVisible();
          expect(errors, "uncaught page errors").toEqual([]);
          if (WRITE) await page.screenshot({ path: path.join(OUT, `${screen.slug}-${vp.name}-${scheme}.png`), fullPage: true });
        });
      }
    });
  }
}
