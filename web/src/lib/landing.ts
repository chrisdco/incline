/**
 * What the landing page says Incline is. Content only, so a new feature is
 * an entry here, not a layout change (docs/design/LANDING.md, web/DESIGN.md).
 * Keep every line true of the shipped app; no roadmap promises. Numbers in
 * mockups are samples and are labelled as such on the page.
 */

export const LANDING_HERO = {
  title: "Beat last time.",
  lede:
    "Incline shows your last session next to every set, then tells you in plain words what's moving, what stalled and what to try next. On your phone, on the web and inside Claude.",
  note: "Android, in alpha. The web app uses the same account.",
} as const;

/** The idea in one Linear-style paragraph: the first sentence in full ink, the rest muted. */
export const LANDING_IDEA = {
  lead: "Most workout apps remember what you lifted.",
  rest:
    " Incline also reads it back to you: which muscles got the work, which lift stopped moving, and the one change most likely to get it going again. The same answer on every screen you use.",
} as const;

/** A sample session for the phone mockups (not anyone's data). */
export const SAMPLE_SETS = [
  { n: "W", prev: "40 kg × 8", kg: "40", reps: "8", done: true },
  { n: "1", prev: "80 kg × 5", kg: "80", reps: "5", done: true },
  { n: "2", prev: "80 kg × 5", kg: "80", reps: "5", done: true, rpe: "@8" },
  { n: "3", prev: "80 kg × 5", kg: "82.5", reps: "5", done: false },
] as const;

/** The gym-floor carousel: one logging detail per slide (gym-floor.tsx draws each visual). */
export const LOG_NOTES = [
  { visual: "prev", title: "Last time, in the row", body: "What you did last session sits next to every set, so the number to beat is never a tap away." },
  { visual: "rest", title: "Rest starts on the tick", body: "Completing a set starts the rest timer, and you get a ping when it's up, even with the phone locked." },
  { visual: "rpe", title: "Effort in one tap", body: "Rate a set once and @8 appears under its number. Change it later from the set menu." },
  { visual: "warmup", title: "Warm-ups stay out of the way", body: "Mark a set W and it doesn't count toward records or volume." },
  { visual: "offline", title: "Works offline", body: "Your phone holds the log. Basements and bad signal don't lose a set; it syncs when you're back." },
] as const;

/**
 * The always-latest Android build (supabase/functions/app-release, see
 * docs/decisions/RELEASES.md). Same link as the dashboard's What's new.
 */
export const ANDROID_URL = "https://hgzihfjzfwdemjaeledc.supabase.co/functions/v1/app-release";

/** One fact, said by every surface (the surface-parity rule in AGENTS.md). */
export const LANDING_FACT = {
  phone: "Bench press hasn't moved in 3 sessions",
  web: { title: "Bench press", status: "Stalled", detail: "80 kg × 5 for 3 sessions" },
  ask: {
    q: "Why has my bench stalled?",
    a: "Three sessions at 80 kg × 5, and your chest sets fell from 14 to 9 a week. Add a set on Thursday, then try 82.5 kg.",
  },
  claude: {
    q: "How's my pressing going?",
    a: "Overhead press is still climbing. Bench has stalled at 80 kg × 5 for three sessions, likely because chest volume dropped. Want me to add a set to Thursday's routine?",
  },
} as const;

/** The plain list at the end: ownership, not features. */
export const LANDING_YOURS = [
  { title: "Bring your history", body: "Import from Hevy or Strong, records and all." },
  { title: "Take it with you", body: "Export every set as CSV whenever you want." },
  { title: "Works offline", body: "Your phone holds the log. Basements and bad signal don't lose a set." },
  { title: "Health Connect", body: "Save workouts to Health Connect, and let logged calories and protein inform your readiness." },
  { title: "Undo for AI", body: "Every change Claude or Ask makes is listed in Settings, and you can undo it." },
  { title: "Your call on the character", body: "Pick a look, or turn it off." },
] as const;

/**
 * Real words from real people only. Empty until there are some, and the
 * section stays hidden while it is.
 */
export const LANDING_QUOTES: { quote: string; name: string; detail?: string }[] = [];
