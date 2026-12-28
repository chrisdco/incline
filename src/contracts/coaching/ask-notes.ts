/**
 * Ask notes (ASK-UI.md "Where Ask sits", `ask-notes`): when Ask has something
 * worth saying unprompted. Pure and deterministic: fixed rules pick the note
 * and write its words from facts the app already has; tapping it opens Ask
 * with a starter question, and only then does the model talk.
 *
 * Rules:
 * - At most one note a day, and never the same note twice within
 *   NOTE_COOLDOWN_DAYS (dismissed or not).
 * - Order: a session missed in the last two days > a new plan phase starting
 *   this week > the longest stalled lift.
 * - A finished plan says nothing about sessions or phases.
 * - Stalls only when still open (no fix proposed or applied yet).
 */
import { PHASE_COPY, type PlanPhase } from '../plans/plan-overview';
import type { PlanDayStatus } from '../plans/plan-progress';

export const NOTE_COOLDOWN_DAYS = 14;
/** How far back a missed session still deserves a word. */
export const MISSED_WINDOW_DAYS = 2;
/** A new phase is news for its first days only. */
export const PHASE_NEWS_DAYS = 2;

export type AskNoteKind = 'missed' | 'phase' | 'stall';

export interface AskNote {
  /** Stable per subject, so the cooldown can recognise it. */
  id: string;
  kind: AskNoteKind;
  title: string;
  body: string;
  /** The question Ask opens with when the note is tapped. */
  ask: string;
}

export interface AskNoteStall {
  exerciseKey: string;
  name: string;
  /** Sessions in a row without a new best. */
  sessions: number;
  status: 'open' | 'proposed' | 'applied';
}

export interface AskNotePlan {
  name: string;
  finished: boolean;
  week: number;
  phase: PlanPhase;
  /** Each week's phase, for spotting a change. */
  phases: readonly { week: number; phase: PlanPhase }[];
  /** First day of the current plan week (local midnight). */
  weekStart: number;
  days: readonly { date: number; status: PlanDayStatus }[];
}

export interface AskNoteInput {
  now: number;
  plan: AskNotePlan | null;
  stalls: readonly AskNoteStall[];
  /** Notes already shown (any outcome), newest last. */
  shown: readonly { id: string; at: number }[];
}

const DAY = 86_400_000;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function midnight(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function ymd(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Calendar days between two local midnights (DST-safe by rounding). */
function daysBetween(a: number, b: number): number {
  return Math.round((midnight(b) - midnight(a)) / DAY);
}

function candidates(input: AskNoteInput): AskNote[] {
  const out: AskNote[] = [];
  const { plan, now } = input;

  if (plan && !plan.finished) {
    const missed = plan.days
      .filter((d) => d.status === 'missed')
      .filter((d) => {
        const ago = daysBetween(d.date, now);
        return ago >= 1 && ago <= MISSED_WINDOW_DAYS;
      })
      .at(-1);
    if (missed) {
      const day = WEEKDAYS[new Date(missed.date).getDay()];
      out.push({
        id: `missed:${ymd(missed.date)}`,
        kind: 'missed',
        title: `You missed ${day}'s session`,
        body: 'Fit it in this week, or shift the plan?',
        ask: `I missed my ${day} session in ${plan.name}. Should I fit it in this week or shift the plan?`,
      });
    }

    const prev = plan.phases.find((p) => p.week === plan.week - 1)?.phase;
    const intoWeek = daysBetween(plan.weekStart, now);
    if (prev && prev !== plan.phase && intoWeek >= 0 && intoWeek < PHASE_NEWS_DAYS) {
      const copy = PHASE_COPY[plan.phase];
      out.push({
        id: `phase:${plan.name}:${plan.week}`,
        kind: 'phase',
        title: `${copy.label} week starts`,
        body: copy.hint,
        ask: `${plan.name} moves into a ${copy.label.toLowerCase()} week. What should I do differently?`,
      });
    }
  }

  const stall = input.stalls
    .filter((s) => s.status === 'open')
    .reduce<AskNoteStall | null>((best, s) => (!best || s.sessions > best.sessions ? s : best), null);
  if (stall) {
    out.push({
      id: `stall:${stall.exerciseKey}`,
      kind: 'stall',
      title: `${stall.name} has stalled`,
      body: `No new best in ${stall.sessions} sessions. Want a fix?`,
      ask: `My ${stall.name} hasn't improved in ${stall.sessions} sessions. What should I change?`,
    });
  }
  return out;
}

/** The one note worth showing now, or null. */
export function pickAskNote(input: AskNoteInput): AskNote | null {
  const today = midnight(input.now);
  if (input.shown.some((s) => midnight(s.at) === today)) return null;
  const recent = new Set(input.shown.filter((s) => input.now - s.at < NOTE_COOLDOWN_DAYS * DAY).map((s) => s.id));
  return candidates(input).find((n) => !recent.has(n.id)) ?? null;
}
