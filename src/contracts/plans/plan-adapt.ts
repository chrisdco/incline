/**
 * Plan suggestions (PLANS.md §4b, plans-adapt). Rules, not a model: each
 * suggestion uses an operation the person already has (a lighter session or
 * week, held until the deload), and the person always applies it. Shown on
 * the app and web plan screens; MCP list_programs and Ask read them too.
 *
 * Built to be tuned: thresholds in ADAPT_RULES (versioned). The app records
 * `plan_suggestion` events (shown, applied, dismissed) so the rules can be
 * checked against what people actually take.
 */
import type { PlanOverview, PlanPhase } from './plan-overview';
import { isLight, type PlanAdjustments } from './plan-shift';

export const ADAPT_RULES = {
  version: 1,
  /** A deload this many weeks away (or nearer) means "hold" rather than "lighter week now". */
  holdIfDeloadWithin: 1,
  /** Share of working sets a lighter session keeps (rounded up, at least one). */
  lightShare: 0.5,
} as const;

/** Working sets for a lighter session: half, rounded up, never zero. */
export function lightSets(targetSets: number): number {
  return Math.max(1, Math.ceil(targetSets * ADAPT_RULES.lightShare));
}

export function nextDeloadWeek(phases: readonly { week: number; phase: PlanPhase }[], week: number): number | null {
  return phases.find((p) => p.week > week && p.phase === 'deload')?.week ?? null;
}

export type SuggestionKind = 'light_week' | 'light_today' | 'hold_for_deload';

export interface PlanSuggestion {
  /** Stable per week/session, so a dismiss sticks: "<kind>:<key>". */
  id: string;
  kind: SuggestionKind;
  title: string;
  body: string;
  /** Sessions to run lighter when applied; null = advice only. */
  light: string[] | null;
  rulesVersion: number;
}

export interface AdaptInput {
  overview: Pick<PlanOverview, 'week' | 'phase' | 'phases' | 'today' | 'thisWeek' | 'finished' | 'started' | 'weekStart'>;
  adjust: PlanAdjustments | null | undefined;
  /** Stalled lifts from the progression review (contracts/coaching/progression). */
  stalls: readonly { name: string; cause: string }[];
  /** Today's check-in, where the surface has one (the app); null elsewhere. */
  readiness: 'fresh' | 'ok' | 'tired' | null;
}


const list = (names: readonly string[]) =>
  names.length <= 2 ? names.join(' and ') : `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;

/** At most two suggestions, most useful first; dismissed and already-applied ones drop out. */
export function planSuggestions(input: AdaptInput): PlanSuggestion[] {
  const o = input.overview;
  if (!o.started || o.finished) return [];
  const a = input.adjust;
  const out: PlanSuggestion[] = [];
  // The week's id is its sessions' key prefix, so every surface (each in its own day frame) agrees.
  const week = o.thisWeek[0]?.key.split('#')[0] ?? `w${o.week}`;
  const nextDeload = nextDeloadWeek(o.phases, o.week);
  const fatigued = input.stalls.filter((s) => s.cause === 'fatigue_program');

  if (fatigued.length && o.phase !== 'deload') {
    if (nextDeload != null && nextDeload - o.week <= ADAPT_RULES.holdIfDeloadWithin) {
      out.push({
        id: `hold_for_deload:${week}`,
        kind: 'hold_for_deload',
        title: 'Hold until the deload',
        body: `${list(fatigued.map((s) => s.name))} stalled together. The deload is next week and should clear it: keep the weights, don't chase reps.`,
        light: null,
        rulesVersion: ADAPT_RULES.version,
      });
    } else {
      const keys = o.thisWeek.filter((d) => d.status === 'today' || d.status === 'upcoming').map((d) => d.key);
      if (keys.length && !keys.every((k) => isLight(a, k))) {
        out.push({
          id: `light_week:${week}`,
          kind: 'light_week',
          title: 'Take a lighter week',
          body: `${list(fatigued.map((s) => s.name))} stalled together after weeks of hard training: that's fatigue, not the lifts. Same sessions this week with half the sets, then carry on.`,
          light: keys,
          rulesVersion: ADAPT_RULES.version,
        });
      }
    }
  }

  const todayKey = o.today.status === 'session' ? o.today.key : null;
  if (input.readiness === 'tired' && todayKey && !isLight(a, todayKey) && o.phase !== 'deload') {
    out.push({
      id: `light_today:${todayKey}`,
      kind: 'light_today',
      title: 'Make today lighter',
      body: `You chose to go lighter today. ${o.today.planned ?? "Today's session"} with half the working sets keeps the habit without digging a hole.`,
      light: [todayKey],
      rulesVersion: ADAPT_RULES.version,
    });
  }

  const dismissed = new Set(a?.dismissed ?? []);
  return out.filter((s) => !dismissed.has(s.id)).slice(0, 2);
}

/**
 * Context for a stalled lift inside a plan (PLANS.md §4b): a stall in Peak or
 * right before a deload is expected fatigue; elsewhere the normal fix stands.
 */
export function stallContext(phase: PlanPhase, week: number, phases: readonly { week: number; phase: PlanPhase }[]): string | null {
  const next = nextDeloadWeek(phases, week);
  const soon = next != null && next - week <= ADAPT_RULES.holdIfDeloadWithin;
  if (phase === 'peak' || soon) return soon ? 'Expected this close to the deload: hold the weight; it should move after.' : 'Expected in the peak weeks: hold the weight; the next block resets it.';
  if (phase === 'deload') return 'Deload week: lighter on purpose, so this stall can wait.';
  return null;
}

/** Tool shape (MCP list_programs' active plan, Ask). */
export function shapeSuggestions(list: readonly PlanSuggestion[]) {
  return list.map((s) => ({ id: s.id, kind: s.kind, title: s.title, body: s.body, light_sessions: s.light?.length ?? 0 }));
}
