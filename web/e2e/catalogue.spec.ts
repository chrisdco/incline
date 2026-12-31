import fs from "node:fs";
import path from "node:path";

import { test, type Page } from "@playwright/test";

import { AUTH_FILE, DEMO, expect, needsKeys } from "./helpers";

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
  testInfo.skip(!DEMO && (!EMAIL || !PASSWORD), "needs E2E_TEST_EMAIL + E2E_TEST_PASSWORD (throwaway Clerk user)");
});
test.use({ storageState: !DEMO && EMAIL && PASSWORD ? AUTH_FILE : undefined });

/** One row per page; flows in FLOWS.md name these slugs. */
const SCREENS = [
  { slug: "home", path: "/" },
  { slug: "ask", path: "/ask" },
  { slug: "plans", path: "/programs" },
  { slug: "plan-new", path: "/programs/new" },
  { slug: "routines", path: "/routines" },
  { slug: "routine-new", path: "/routines/new" },
  // One of each detail page: the list's first link, since demo ids move with the date.
  { slug: "plan", path: "/programs", open: 'main a[href^="/programs/"]:has-text("Active")' },
  { slug: "routine", path: "/routines", open: 'main a[href^="/routines/"]:not([href$="/new"])' },
  { slug: "workout", path: "/workouts", open: 'main a[href^="/workouts/"]' },
  { slug: "exercise", path: "/exercises/seed:1" },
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
  { slug: "welcome", path: "/welcome" },
  { slug: "people", path: "/admin/people" },
  // Demo-only ids: signed in to a real account these show "nothing here".
  { slug: "friends", path: "/people" },
  { slug: "friend-requests", path: "/people/list/requests" },
  { slug: "friend", path: "/people/leo.lifts" },
  { slug: "person", path: "/admin/people/user_demo2" },
  { slug: "coaching", path: "/coaching" },
  { slug: "coached-person", path: "/coaching/user_demo2" },
  { slug: "coach-suggest", path: "/coaching/user_demo2/routines/e0000000-0000-4000-8000-000000000001" },
  { slug: "coach-invite", path: "/coach/c0000000-0000-4000-8000-000000000401" },
] as const;

const VIEWPORTS = [
  { name: "desktop", width: 1280, height: 800 },
  { name: "phone", width: 390, height: 844 },
] as const;

async function settle(page: Page) {
  // Not "networkidle": link prefetching and analytics keep the network busy,
  // so it measures background traffic, not the page. Ready = loaded and every
  // streaming skeleton (loading.tsx shells, Suspense fallbacks) replaced.
  await page.waitForLoadState("load");
  await expect(page.locator('[role="status"][aria-label="Loading…"], .animate-pulse')).toHaveCount(0, { timeout: 15_000 });
}

for (const vp of VIEWPORTS) {
  for (const scheme of ["light", "dark"] as const) {
    test.describe(`${vp.name} ${scheme}`, () => {
      // Reduced motion: count-ups and fades would be photographed half way.
      test.use({ viewport: { width: vp.width, height: vp.height }, colorScheme: scheme, contextOptions: { reducedMotion: "reduce" } });
      for (const screen of SCREENS) {
        test(screen.slug, async ({ page }) => {
          const errors: string[] = [];
          page.on("pageerror", (e) => errors.push(e.message));
          const t0 = Date.now();
          await page.goto(screen.path);
          if ("open" in screen && process.env.E2E_DEMO !== "empty") await page.goto((await page.locator(screen.open).first().getAttribute("href"))!);
          await settle(page);
          // Load timing per page (navigation timing + when it settled), appended to
          // test-results/catalogue-timing.jsonl so slow pages show up without anyone clicking.
          const nav = await page.evaluate(() => {
            const n = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
            const fcp = performance.getEntriesByName("first-contentful-paint")[0];
            return n ? { ttfb: Math.round(n.responseStart), domReady: Math.round(n.domContentLoadedEventEnd), fcp: fcp ? Math.round(fcp.startTime) : null } : null;
          });
          fs.mkdirSync("test-results", { recursive: true });
          fs.appendFileSync("test-results/catalogue-timing.jsonl", JSON.stringify({ screen: screen.slug, vp: vp.name, scheme, settledMs: Date.now() - t0, ...nav }) + "\n");
          await expect(page.locator("main#main")).toBeVisible();
          // The shell is there at every width: sidebar on desktop, bottom bar on phone.
          await expect(page.getByRole("navigation", { name: "Main" }).filter({ visible: true }).first()).toBeVisible();
          expect(errors, "uncaught page errors").toEqual([]);
          if (WRITE) await page.screenshot({ path: path.join(OUT, `${screen.slug}${process.env.E2E_DEMO === "empty" ? "-empty" : ""}-${vp.name}-${scheme}.png`), fullPage: true });
        });
      }
    });
  }
}
