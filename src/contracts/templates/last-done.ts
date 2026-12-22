const DAY = 86_400_000;

function localMidnight(ms: number): number {
  return new Date(ms).setHours(0, 0, 0, 0);
}

/**
 * When a routine was last done, in the words people use: today, yesterday,
 * days up to two weeks, then weeks, then months. Counts calendar days, so a
 * late session yesterday is "yesterday" the next morning.
 */
export function formatLastDone(at: number | null, now: number): string {
  if (at == null) return 'Not done yet';
  // Rounded: a clock change makes one of the days 23 or 25 hours long.
  const days = Math.max(0, Math.round((localMidnight(now) - localMidnight(at)) / DAY));
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.floor(days / 7)} weeks ago`;
  if (days < 365) return `${Math.floor(days / 30)} months ago`;
  return 'Over a year ago';
}

/** The day a planned session falls on: "Today", "Tomorrow", a weekday this week, else a date. */
export function formatPlannedDay(at: number, now: number): string {
  const days = Math.round((localMidnight(at) - localMidnight(now)) / DAY);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days < 7) return new Date(at).toLocaleDateString(undefined, { weekday: 'long' });
  return new Date(at).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

/** How long a routine usually takes, and how many workouts that rests on. */
export interface TypicalDuration {
  minutes: number;
  sessions: number;
}

/**
 * The middle one of the recent workouts, not the average: a workout left
 * running overnight must not turn a 50-minute routine into three hours.
 */
export function typicalDuration(seconds: readonly number[]): TypicalDuration | null {
  const sorted = seconds.filter((s) => s > 0).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return { minutes: Math.max(1, Math.round(median / 60)), sessions: sorted.length };
}
