/**
 * Demo mode: the web app runs with no keys, a fake signed-in person and an
 * in-memory database (lib/demo/db.ts), so anyone (or an agent) can render
 * and screenshot every signed-in page locally. Never on in a production
 * build: NODE_ENV is inlined at build time.
 *
 *   NEXT_PUBLIC_INCLINE_DEMO=1 pnpm dev        → seeded with ~10 weeks of training
 *   NEXT_PUBLIC_INCLINE_DEMO=empty pnpm dev    → a brand-new, empty account
 *
 * A production build only honours it with NEXT_PUBLIC_INCLINE_DEMO_BUILD=1
 * too (scripts/demo.mjs --prod, to measure real speed locally); next.config
 * refuses both on Vercel.
 */
const raw = process.env.NEXT_PUBLIC_INCLINE_DEMO;
const allowed = process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_INCLINE_DEMO_BUILD === "1";
export const DEMO: false | "full" | "empty" = !allowed ? false : raw === "1" || raw === "full" ? "full" : raw === "empty" ? "empty" : false;

export const DEMO_USER_ID = "user_demo";
export const DEMO_NAME = "Sam Rivera";
