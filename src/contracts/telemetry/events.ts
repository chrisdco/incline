/**
 * Product events and feedback (one list for every surface that records).
 *
 * Purpose: see what people actually hit so the rules can be tuned from use,
 * not guesses: searches that found nothing usable, workouts thrown away,
 * plan adjustments, suggested weights people overrode, and anything they
 * report themselves. Outliers come from counting these per day and per
 * version (docs/decisions/TELEMETRY.md has the queries).
 *
 * Rules:
 * - A short fixed list. A new event is added here first, with why it exists.
 * - Props are small and typed below; never workout notes, chat text, names
 *   of people, or health values. A search query is kept (cut to 60
 *   characters) because the query is what tells us which exercise is missing.
 * - Opt-out lives in Settings → Privacy; feedback is always the user's choice.
 * - 30 days on the device, 180 days in the cloud.
 */

export const EVENT_RETENTION_DAYS = { device: 30, cloud: 180 } as const;

export interface EventProps {
  /** App opened: `cold` start or `resume` from background. */
  app_open: { kind: 'cold' | 'resume' };
  /** The exercise picker closed with a query typed and nothing picked. */
  search_no_pick: { query: string; results: number; surface: 'picker' | 'library' };
  /** A custom exercise was created; `from_search` when right after a search. */
  exercise_created: { from_search: boolean };
  /** Two records of one lift merged (contracts/catalog/same-lift). */
  exercise_merged: { from: string; into: string };
  /** A workout ended: kept or discarded, with its size. */
  workout_finished: { sets: number; minutes: number };
  workout_discarded: { sets: number; minutes: number };
  /** The suggested weight for a set was changed before logging it. */
  suggestion_override: { lift: string; suggested: number; used: number };
  /** A plan adjustment from the plan screen (contracts/plans/plan-shift). */
  plan_adjust: { op: string };
  /** A plan suggestion (contracts/plans/plan-adapt) was shown, applied or dismissed. */
  plan_suggestion: { kind: string; action: 'shown' | 'applied' | 'dismissed'; rules: number };
  /** A plan saved from the builder: which preset (crowd, arc) people actually start from. */
  plan_built: { crowd: string; arc: string; weeks: number; days: number; minutes: number };
  /** The user sent feedback (the text itself goes to the feedback table). */
  feedback_sent: { kind: FeedbackKind };
}

export type EventName = keyof EventProps;

export const EVENT_NAMES: readonly EventName[] = [
  'app_open',
  'search_no_pick',
  'exercise_created',
  'exercise_merged',
  'workout_finished',
  'workout_discarded',
  'suggestion_override',
  'plan_adjust',
  'plan_suggestion',
  'plan_built',
  'feedback_sent',
];

export type FeedbackKind = 'bug' | 'idea' | 'question';
export const FEEDBACK_KINDS: readonly { kind: FeedbackKind; label: string; hint: string }[] = [
  { kind: 'bug', label: 'Something is wrong', hint: 'What happened, and what did you expect?' },
  { kind: 'idea', label: 'An idea', hint: 'What would make this better for you?' },
  { kind: 'question', label: 'A question', hint: 'Ask anything about Incline.' },
];
export const FEEDBACK_MAX = 2000;

const MAX_TEXT = 60;

/** Clamp props to the documented shape: short strings, finite numbers. */
export function cleanProps<N extends EventName>(name: N, props: EventProps[N]): EventProps[N] {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(props as Record<string, unknown>)) {
    if (typeof v === 'string') out[k] = v.trim().slice(0, MAX_TEXT);
    else if (typeof v === 'number') out[k] = Number.isFinite(v) ? Math.round(v * 100) / 100 : 0;
    else if (typeof v === 'boolean') out[k] = v;
  }
  void name;
  return out as EventProps[N];
}

export function isEventName(x: unknown): x is EventName {
  return typeof x === 'string' && (EVENT_NAMES as readonly string[]).includes(x);
}

export function isFeedbackKind(x: unknown): x is FeedbackKind {
  return x === 'bug' || x === 'idea' || x === 'question';
}
