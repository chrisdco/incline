import { test, type Page } from "@playwright/test";

import { expect, needsKeys } from "./helpers";

/**
 * The landing page walk, automated: what used to be checked by eye at each
 * size. Runs against the local dev server, or a deployed preview with
 * E2E_BASE_URL (+ E2E_VERCEL_SHARE when it's protected):
 *
 *   E2E_BASE_URL=https://<preview> E2E_VERCEL_SHARE=<token> pnpm exec playwright test landing
 *
 * Full-page screenshots for every size and theme are attached to the report
 * (test-results/), so the look can still be judged by a person.
 */
needsKeys();

const SIZES = [
  { name: "phone", width: 375, height: 812 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "laptop", width: 1280, height: 800 },
] as const;

async function open(page: Page) {
  const share = process.env.E2E_VERCEL_SHARE;
  // The share token sets a cookie on first visit; after that "/" is enough.
  await page.goto(share ? `/?_vercel_share=${share}` : "/");
  await expect(page.getByRole("heading", { level: 1, name: "Beat last time." })).toBeVisible();
}

for (const size of SIZES) {
  for (const scheme of ["light", "dark"] as const) {
    test(`${size.name} ${scheme}: fits, nav reads, screenshot`, async ({ page }, info) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.emulateMedia({ colorScheme: scheme });
      await open(page);

      // Nothing wider than the screen.
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, "horizontal overflow in px").toBeLessThanOrEqual(0);

      // The nav sits on a surface at the top (the hero's dots run under it).
      const navBg = await page.locator("header > div").first().evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(navBg, "nav background").not.toMatch(/rgba\(0, 0, 0, 0\)|transparent/);

      // Every section is there.
      for (const name of [
        "Built for the gym floor.",
        "One log. Four places that agree.",
        "Progress you can read.",
        "Ask about your own training.",
      ]) {
        await expect(page.getByRole("heading", { level: 2, name })).toBeAttached();
      }

      // Phones: the gym tabs stay on one row.
      if (size.width < 640) {
        const tabsHeight = await page.getByRole("tablist", { name: "Logging details" }).evaluate((el) => el.clientHeight);
        expect(tabsHeight, "gym tabs height").toBeLessThan(50);
      }

      await info.attach(`${size.name}-${scheme}`, {
        body: await page.screenshot({ fullPage: true }),
        contentType: "image/png",
      });
    });
  }
}

test("nav links land on real sections", async ({ page }) => {
  await open(page);
  const hrefs = await page.locator('nav[aria-label="Sections"] a').evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  expect(hrefs.length).toBeGreaterThan(0);
  for (const h of hrefs) {
    expect(h).toMatch(/^#/);
    await expect(page.locator(h as string)).toBeAttached();
  }
});

test("keyboard: every stop shows a focus ring", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page);
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press("Tab");
    // Controls that fade in on focus take 200ms; judge them after it.
    await page.waitForTimeout(250);
    const f = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return {
        what: `${el.tagName} ${el.getAttribute("aria-label") ?? el.textContent?.trim().slice(0, 30)}`,
        ring: cs.outlineStyle !== "none" && cs.outlineWidth !== "0px",
        seen: r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && Number(cs.opacity) > 0,
      };
    });
    if (!f) continue;
    expect(f.ring, `focus ring on ${f.what}`).toBe(true);
    expect(f.seen, `focused element visible: ${f.what}`).toBe(true);
  }
});

test("reduced motion: demos rest on their end state, no pause buttons", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  await expect(page.getByText("82.5").first()).toBeAttached();
  await expect(page.getByRole("button", { name: /^Pause / })).toHaveCount(0);
});

test("gym floor: next moves the carousel", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page);
  const tabs = page.getByRole("tablist", { name: "Logging details" }).getByRole("tab");
  await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
});

test("everywhere: picking a surface stops on it", async ({ page }) => {
  await open(page);
  const claude = page.getByRole("button", { name: "Claude", exact: true });
  await claude.click();
  await expect(claude).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Play the sequence" })).toBeAttached();
});

test("ask: apply adds the set, undo takes it back, not now leaves it", async ({ page }) => {
  await open(page);
  const sets = page.getByRole("list", { name: "Bench press sets on Thursday" }).getByRole("listitem");
  await expect(sets).toHaveCount(3);
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(sets).toHaveCount(4);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(sets).toHaveCount(3);
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(page.getByText("Thursday stays as it is")).toBeVisible();
  await expect(sets).toHaveCount(3);
});

test("privacy: linked from the footer, public, names the contact", async ({ page }) => {
  await open(page);
  await page.locator("footer").getByRole("link", { name: "Privacy" }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByRole("heading", { level: 1, name: "Privacy" })).toBeVisible();
  await expect(page.locator("#delete")).toBeAttached();
  await expect(page.getByRole("link", { name: /@/ }).first()).toBeVisible();
});

test("changelog: linked from the footer, public, tags each change", async ({ page }) => {
  await open(page);
  await page.locator("footer").getByRole("link", { name: "Changelog" }).click();
  await expect(page).toHaveURL(/\/changelog$/);
  await expect(page.getByRole("heading", { level: 1, name: "Changelog" })).toBeVisible();
  await expect(page.getByText("Fixed", { exact: true }).first()).toBeVisible();
  const toggle = page.getByRole("button", { name: /^What's in Build/ }).first();
  await toggle.click();
  // Open, the same button reads "Less".
  await expect(page.getByRole("button", { name: "Less", exact: true })).toHaveAttribute("aria-expanded", "true");
});
