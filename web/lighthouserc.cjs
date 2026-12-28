/**
 * Speed budgets (docs/design/FLOWS.md → Checks). Lighthouse loads the main
 * signed-in pages of a production demo build (src/lib/demo, no keys) three
 * times each on a throttled mid-range phone profile and fails when a budget
 * is crossed. Run: `pnpm perf` (builds the demo first).
 *
 * Two levels. ERRORS are a ratchet at today's baseline (2026-12-10, mobile
 * profile: Home LCP 4.5 s, Ask 3.8 s, Progress TBT 0.9 s, JS up to 415 KB),
 * so a PR can't make things slower. WARNINGS are the targets (Core Web
 * Vitals "good"): the web-perf slice (WORK-QUEUE) brings pages under them,
 * then the errors tighten to match.
 */
const PORT = 3133;
/** LH_BASE=http://localhost:3134 reuses a demo server that is already running. */
const BASE = process.env.LH_BASE ?? `http://localhost:${PORT}`;
const PAGES = ["/", "/workouts", "/programs", "/progress", "/exercises", "/ask"];

module.exports = {
  ci: {
    collect: {
      ...(process.env.LH_BASE
        ? {}
        : { startServerCommand: `node scripts/demo.mjs full ${PORT} --prod`, startServerReadyPattern: "Ready in", startServerReadyTimeout: 400000 }),
      url: PAGES.map((p) => `${BASE}${p}`),
      numberOfRuns: 3,
      // Mobile profile (Lighthouse default: throttled mid-range phone); LH_PRESET=desktop for desktop.
      settings: { ...(process.env.LH_PRESET === "desktop" ? { preset: "desktop" } : {}), chromeFlags: "--headless=new" },
    },
    assert: {
      assertions: {
        // Ratchet (fail): no slower than today.
        "largest-contentful-paint": ["error", { maxNumericValue: 5000, aggregationMethod: "median-run" }],
        "cumulative-layout-shift": ["error", { maxNumericValue: 0.1, aggregationMethod: "median-run" }],
        "total-blocking-time": ["error", { maxNumericValue: 1200, aggregationMethod: "median-run" }],
        "resource-summary:script:size": ["error", { maxNumericValue: 460000 }],
        // Targets (warn): where web-perf takes them.
        "first-contentful-paint": ["warn", { maxNumericValue: 1800, aggregationMethod: "median-run" }],
        "interactive": ["warn", { maxNumericValue: 3800, aggregationMethod: "median-run" }],
      },
    },
    upload: { target: "filesystem", outputDir: "./test-results/lighthouse" },
  },
};
