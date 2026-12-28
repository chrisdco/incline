import { defineConfig, devices } from "@playwright/test";

/**
 * Web E2E. Unauthenticated specs need Clerk publishable + Supabase anon keys
 * (public-safe, commit nothing — pass via env). Authenticated specs additionally
 * need E2E_TEST_EMAIL + E2E_TEST_PASSWORD (a throwaway Clerk user) and skip
 * otherwise, so CI without secrets still runs the public suite.
 */
// Demo gets its own port: 3110 is often another project's dev server here.
const PORT = Number(process.env.E2E_PORT ?? (process.env.E2E_DEMO ? 3134 : 3110));
/**
 * E2E_BASE_URL points the run at a deployed build (a Vercel preview) instead
 * of a local dev server; no keys needed then. For a protected preview, also
 * pass E2E_VERCEL_SHARE (the share-link token; never commit it).
 */
const REMOTE = process.env.E2E_BASE_URL;
/** E2E_DEMO=1 runs against the keyless demo app (scripts/demo.mjs); E2E_DEMO=empty for a new account. */
const DEMO = process.env.E2E_DEMO;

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
    // Demo runs a production build: real speed numbers and no per-page compile waits.
    command: DEMO ? `node scripts/demo.mjs ${DEMO === "empty" ? "empty" : "full"} ${PORT} --prod` : `npm run dev -- --port ${PORT}`,
    url: DEMO ? `http://localhost:${PORT}/` : `http://localhost:${PORT}/sign-in`,
    reuseExistingServer: !process.env.CI,
    timeout: DEMO ? 400_000 : 120_000,
    env: {
      NEXT_TELEMETRY_DISABLED: "1",
    },
  },
});
