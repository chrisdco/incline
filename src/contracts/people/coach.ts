import { isUuid } from './threads';

/**
 * Coaching (docs/decisions/PEOPLE.md §2, table in supabase/relationships.sql).
 * The person being coached picks what the coach may see. Every read a coach
 * makes asks `coachCan` with the stored link, on every request; being the
 * app's owner gives nothing.
 */

/** Only what works today. Plan changes and messages join when they are built, off until the friend says yes. */
export const COACH_SCOPES = [
  { id: 'view_training', label: 'See your training', hint: 'Workouts, stalled lifts and plan progress', short: 'training', start: true },
  { id: 'view_friction', label: 'See where you got stuck', hint: 'Discarded workouts and searches that found nothing', short: 'stuck points', start: false },
] as const;
export type CoachScope = (typeof COACH_SCOPES)[number]['id'];

export const NEVER_SHARED = 'Never shared: body weight, photos, notes and Ask chats.';

export type CoachLinkStatus = 'pending' | 'active' | 'ended';
export type CoachLink = { id: string; from_name: string; status: CoachLinkStatus; scopes: CoachScope[] };
/** Columns the friend's phone and web select (own links only, RLS). */
export const COACH_LINK_COLUMNS = 'id, from_name, status, scopes';

/** Known scopes once each, in the order shown; anything else is dropped. */
export function coachScopes(value: unknown): CoachScope[] {
  return Array.isArray(value) ? COACH_SCOPES.map((s) => s.id).filter((id) => value.includes(id)) : [];
}

/** What the switches start at on an invite. */
export const STARTING_SCOPES: CoachScope[] = COACH_SCOPES.filter((s) => s.start).map((s) => s.id);

export function coachCan(link: { status: string; scopes: readonly string[] } | null | undefined, scope: CoachScope): boolean {
  return link?.status === 'active' && link.scopes.includes(scope);
}

export function parseCoachLink(value: unknown): CoachLink | null {
  const v = (value ?? {}) as Record<string, unknown>;
  if (!isUuid(v.id) || typeof v.from_name !== 'string') return null;
  if (v.status !== 'pending' && v.status !== 'active' && v.status !== 'ended') return null;
  return { id: v.id, from_name: v.from_name, status: v.status, scopes: coachScopes(v.scopes) };
}

/** "Sees your training and stuck points", for the settings row. */
export function sharedText(link: Pick<CoachLink, 'status' | 'scopes'>): string {
  if (link.status === 'pending') return 'Waiting for your answer';
  const shared = COACH_SCOPES.filter((s) => link.scopes.includes(s.id)).map((s) => s.short);
  return shared.length ? `Sees your ${shared.join(' and ')}` : 'Sees nothing right now';
}

// ---------- what the coach sees ----------

export type CoachTraining = {
  /** Workouts in the last 7 days. */
  week: number;
  streakWeeks: number;
  lastTrained: string | null;
  plan: { name: string; week: number; weeks: number; weekDone: number; weekScheduled: number; finished: boolean } | null;
  stalled: { exercise: string; sessions: number; best: string; why: string }[];
  workouts: { id: string; name: string; date: string; minutes: number; sets: number }[];
};
export type CoachFriction = { searches: { query: string; times: number }[]; discarded: number };
/** null: not shared. The coach's page says so and shows nothing more. */
export type CoachView = { training: CoachTraining | null; friction: CoachFriction | null };

/** Days of events behind "where they got stuck". */
export const FRICTION_DAYS = 30;

/**
 * Field by field on purpose. The plan and workout shapes other surfaces use
 * also carry weigh-ins, notes and steps; a spread here would share them.
 */
export function shapeCoachTraining(i: CoachTraining): CoachTraining {
  return {
    week: i.week,
    streakWeeks: i.streakWeeks,
    lastTrained: i.lastTrained,
    plan: i.plan && {
      name: i.plan.name,
      week: i.plan.week,
      weeks: i.plan.weeks,
      weekDone: i.plan.weekDone,
      weekScheduled: i.plan.weekScheduled,
      finished: i.plan.finished,
    },
    stalled: i.stalled.map((s) => ({ exercise: s.exercise, sessions: s.sessions, best: s.best, why: s.why })),
    workouts: i.workouts.map((w) => ({ id: w.id, name: w.name, date: w.date, minutes: w.minutes, sets: w.sets })),
  };
}

/** Counts only: never when, or on which screen. */
export function shapeCoachFriction(events: readonly { name: string; props: unknown }[]): CoachFriction {
  const searches = new Map<string, { query: string; times: number }>();
  let discarded = 0;
  for (const e of events) {
    if (e.name === 'workout_discarded') discarded++;
    const raw = e.name === 'search_no_pick' ? (e.props as { query?: unknown } | null)?.query : null;
    const query = typeof raw === 'string' ? raw.trim() : '';
    // Two letters is someone still typing, not a lift they couldn't find.
    if (query.length < 3) continue;
    const key = query.toLowerCase();
    const row = searches.get(key) ?? { query, times: 0 };
    row.times++;
    searches.set(key, row);
  }
  return { searches: [...searches.values()].sort((a, b) => b.times - a.times).slice(0, 8), discarded };
}

/** The coach's side of an open link, on the People page. */
export type CoachingOf = { id: string; status: 'pending' | 'active'; scopes: CoachScope[] };
export type CoachInviteResult = 'sent' | 'open' | 'wait';
