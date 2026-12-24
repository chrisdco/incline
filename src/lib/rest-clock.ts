/**
 * Rest countdown rules, without React or the phone: what a tick means, and
 * what is left of a rest after the app was killed (use-rest-timer.ts).
 */

/** A rest as kept in kv while it runs, so a killed app can pick it up again. */
export interface SavedRest {
  sessionId: number;
  /** Epoch ms when it ends. */
  deadline: number;
  total: number;
}

export type RestTick = { done: true } | { done: false; remaining: number; deadline: number };

/** The clock can't give time back; more left than a moment ago means it was changed. */
const CLOCK_SLACK_S = 2;

/**
 * Seconds left at `now`. If the phone's clock was set back meanwhile, the rest
 * goes on from what the bar last showed instead of growing by an hour.
 */
export function restTick(rest: { deadline: number; remaining: number }, now: number): RestTick {
  const left = Math.ceil((rest.deadline - now) / 1000);
  if (left <= 0) return { done: true };
  if (left <= rest.remaining + CLOCK_SLACK_S) return { done: false, remaining: left, deadline: rest.deadline };
  return { done: false, remaining: rest.remaining, deadline: now + rest.remaining * 1000 };
}

/** What to resume when a workout opens in a new process; null = that rest is over or not this workout's. */
export function restToResume(saved: SavedRest | null, sessionId: number, now: number): RestTick | null {
  if (!saved || saved.sessionId !== sessionId) return null;
  const tick = restTick({ deadline: saved.deadline, remaining: saved.total }, now);
  return tick.done ? null : tick;
}

export function parseSavedRest(raw: string | null): SavedRest | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<SavedRest>;
    const ok = [v.sessionId, v.deadline, v.total].every((n) => typeof n === 'number' && Number.isFinite(n) && n > 0);
    return ok ? (v as SavedRest) : null;
  } catch {
    return null;
  }
}
