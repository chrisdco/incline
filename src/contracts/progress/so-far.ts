/**
 * A week or month still running, against the same days of the one before.
 * Comparing three days with seven said "down 98%" every Thursday. Pure numbers
 * and words, so the app and the web Progress page say the same thing.
 */
export type SoFarPeriod = 'week' | 'month' | 'last7';

export interface SoFar {
  /** Volume of the running period, canonical kg. */
  volume: number;
  /** Against the same days before; null when either side has nothing. */
  deltaPct: number | null;
  /** Last day index compared: today once trained today, else yesterday. */
  through: number;
  /** Workouts in the running period, and by the same day before. Absent when the surface can't count them. */
  sessions?: { now: number; before: number };
}

const sum = (days: readonly (number | null)[]) => days.reduce<number>((a, d) => a + (d ?? 0), 0);

/** `current` and `previous` hold one volume per day from the period's first day. */
export function compareSoFar(
  current: readonly (number | null)[],
  previous: readonly (number | null)[],
  todayIndex: number,
): SoFar {
  const volume = sum(current.slice(0, todayIndex + 1));
  // Before today's workout, today can't count against you.
  const through = (current[todayIndex] ?? 0) > 0 ? todayIndex : todayIndex - 1;
  const before = through >= 0 ? sum(previous.slice(0, through + 1)) : 0;
  return {
    volume,
    deltaPct: volume > 0 && before > 0 ? Math.round(((volume - before) / before) * 100) : null,
    through,
  };
}

/** The last seven whole days against the seven before them. */
export function compareLast7(volume: number, before: number): SoFar {
  return { volume, deltaPct: volume > 0 && before > 0 ? Math.round(((volume - before) / before) * 100) : null, through: 6 };
}

export interface SoFarNote {
  /** The figure, e.g. "8% more"; absent when there is nothing to compare. */
  change?: string;
  text: string;
}

const EMPTY: Record<SoFarPeriod, string> = {
  week: 'No weight logged yet this week.',
  month: 'No weight logged yet this month.',
  last7: 'No weight logged in the last 7 days.',
};

/** `byDay` names the compared day: "Thursday" for a week, "Nov 22" for a month. */
export function soFarNote(soFar: SoFar, period: SoFarPeriod, byDay: string): SoFarNote | null {
  if (soFar.volume <= 0) return { text: EMPTY[period] };
  if (soFar.deltaPct == null) return null;
  const than = period === 'last7' ? 'the 7 days before' : period === 'week' ? `by ${byDay} last week` : `by ${byDay}`;
  if (soFar.deltaPct === 0) return { text: `Same as ${than}` };
  return { change: `${Math.abs(soFar.deltaPct)}% ${soFar.deltaPct > 0 ? 'more' : 'less'}`, text: `than ${than}` };
}

/** "3 workouts, 4 by then" ("the same by then" when equal); just the count with nothing before to compare to. */
export function sessionsSoFarNote(soFar: SoFar, period: SoFarPeriod): string | null {
  const s = soFar.sessions;
  if (!s || (s.now === 0 && s.before === 0)) return null;
  const now = `${s.now} workout${s.now === 1 ? '' : 's'}`;
  if (s.before === 0) return now;
  return `${now}, ${s.now === s.before ? 'the same' : s.before} ${period === 'last7' ? 'the 7 days before' : 'by then'}`;
}

export const SO_FAR_LABEL: Record<SoFarPeriod, string> = {
  week: 'Volume, this week so far',
  month: 'Volume, this month so far',
  last7: 'Volume, last 7 days',
};
