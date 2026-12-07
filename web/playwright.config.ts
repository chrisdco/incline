import { defineConfig, devices } from "@playwright/test";

/**
 * Web E2E. Unauthenticated specs need Clerk publishable + Supabase anon keys
 * (public-safe, commit nothing — pass via env). Authenticated specs additionally
 * need E2E_TEST_EMAIL + E2E_TEST_PASSWORD (a throwaway Clerk user) and skip
 * otherwise, so CI without secrets still runs the public suite.
 */
const PORT = Number(process.env.E2E_PORT ?? 3110);
/**
 * E2E_BASE_URL points the run at a deployed build (a Vercel preview) instead
 * of a local dev server; no keys needed then. For a protected preview, also
 * pass E2E_VERCEL_SHARE (the share-link token; never commit it).
 */
const REMOTE = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  reporter: "list",
  use: {
    baseURL: REMOTE ?? `http://localhost:${PORT}`,
    trace: "on-first-retry",
  },
  projects: [
    // Signs the test user in once; authed.spec.ts reuses the saved session.
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    { name: "chromium", use: { ...devices["Desktop Chrome"] }, dependencies: ["setup"] },
  ],
  webServer: REMOTE
    ? undefined
    : {
    command: `npm run dev -- --port ${PORT}`,
    url: `http://localhost:${PORT}/sign-in`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      NEXT_TELEMETRY_DISABLED: "1",
    },
  },
});
