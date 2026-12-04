/**
 * What the landing page says Incline is. Content only, so adding a feature is
 * one entry here, not a layout change (docs/design/LANDING.md). Keep every
 * line true of the shipped app; no roadmap promises.
 */

export type LandingIcon =
  | "log"
  | "plan"
  | "progress"
  | "stall"
  | "ask"
  | "claude"
  | "health"
  | "web"
  | "import"
  | "offline"
  | "photos"
  | "reports";

export interface LandingFeature {
  icon: LandingIcon;
  title: string;
  body: string;
}

export interface LandingChapter {
  id: string;
  /** Small label above the heading, e.g. "01 · Log". */
  eyebrow: string;
  title: string;
  lede: string;
  features: LandingFeature[];
}

export const LANDING_HERO = {
  eyebrow: "Strength training log",
  title: "Lift, log, and get honest answers.",
  lede:
    "Incline is a fast, offline workout log that tells you what's working, what stalled and why, in plain words. On your phone, on the web, and inside Claude.",
} as const;

/** The page's spine: each chapter is one job Incline does for you. */
export const LANDING_CHAPTERS: LandingChapter[] = [
  {
    id: "log",
    eyebrow: "01 · Log",
    title: "Built for the gym floor.",
    lede: "Big targets, last time's numbers in line, and nothing to wait for.",
    features: [
      { icon: "offline", title: "Works offline", body: "Your phone holds the log. Basements and bad signal don't lose a set." },
      { icon: "log", title: "Last time, in line", body: "Every set shows what you did last session, so you know what to beat." },
      { icon: "plan", title: "Routines and programs", body: "Plan the week once; Today shows what's next, rest days included." },
    ],
  },
  {
    id: "understand",
    eyebrow: "02 · Understand",
    title: "Progress you can read.",
    lede: "Not just charts. Incline says what changed and what to do about it.",
    features: [
      { icon: "progress", title: "Sets per muscle", body: "A body map of where the work went this week, against the week before." },
      { icon: "stall", title: "Stalled lifts, with a fix", body: "When a lift stops moving, you get the likely cause and one change to try." },
      { icon: "reports", title: "Week and month recaps", body: "Records, streaks and volume, summed up when the week is done." },
    ],
  },
  {
    id: "ask",
    eyebrow: "03 · Ask",
    title: "Ask about your own training.",
    lede: "Ask reads your log, not the internet's average lifter, and shows its working.",
    features: [
      { icon: "ask", title: "Ask in the app", body: "\"Why did my bench stall?\" gets an answer from your own sessions." },
      { icon: "claude", title: "Connect Claude", body: "Claude can read your log and draft routines. You approve every change, and can undo it." },
      { icon: "photos", title: "Photos too", body: "Send a photo of a machine or a whiteboard program and ask about it." },
    ],
  },
  {
    id: "yours",
    eyebrow: "04 · Yours",
    title: "Your data, everywhere you are.",
    lede: "One log behind every screen, and you can take it with you.",
    features: [
      { icon: "web", title: "A web app", body: "Plan routines and review progress on a bigger screen. It syncs both ways." },
      { icon: "health", title: "Health Connect", body: "Save workouts to Health Connect, and let logged calories and protein inform your readiness." },
      { icon: "import", title: "Import and export", body: "Bring your history from Hevy or Strong. Export everything as CSV any time." },
    ],
  },
];

/** Where the same log shows up; mirrors the surface-parity rule in AGENTS.md. */
export const LANDING_SURFACES = [
  { name: "Phone", body: "Log sessions, offline first." },
  { name: "Web", body: "Plan and review on a big screen." },
  { name: "Ask", body: "Questions about your own training." },
  { name: "Claude", body: "Your log as a connector, with undo." },
] as const;
