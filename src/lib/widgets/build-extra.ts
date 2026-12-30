/**
 * Snapshot builders for the secondary widgets: Streak, Month, Volume chart
 * and Routines. Pure and unit-tested, like build-today —
 * the widget runtime only receives these props.
 *
 * Every widget carries the deep link its tap opens (`open:` targets are
 * handled by the expo-widgets patch in patches/).
 */
import { plural, themeOf, type WidgetTheme } from './types';

export const WIDGET_LINKS = {
  home: 'incline:///',
  /** Resume the running workout, else start an empty one. */
  start: 'incline:///start',
  /** Resume the running workout, else start this routine. */
  startRoutine: (id: number) => `incline:///start?routine=${id}`,
  workouts: 'incline:///workouts',
  /** The Plans list: anyone can pick or make one there; building with AI is not on for most accounts. */
  plans: 'incline:///workouts?tab=programs',
  program: (id: number) => `incline:///program/${id}`,
  summary: (id: number) => `incline:///summary/${id}`,
  calendar: 'incline:///calendar',
  progress: 'incline:///progress',
  session: (id: number) => `incline:///session/${id}`,
  routine: (id: number) => `incline:///workout/${id}`,
} as const;

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const WEEK_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/**
 * "▲ 4" / "▼ 2h 05m" / '' when there is nothing to compare against.
 * Never null: values nested inside arrays must be non-null or the native
 * Widget constructor throws ("Value is null, expected an Object") and the
 * app dies on launch (alpha 3 smoke test).
 */
export function formatDelta(cur: number, prev: number, fmt: (v: number) => string): string {
  if (prev <= 0 || cur === prev) return '';
  return `${cur > prev ? '▲' : '▼'} ${fmt(Math.abs(cur - prev))}`;
}

/** Widget-sized duration: "45m", "16h 35m". */
export function formatWidgetDuration(sec: number): string {
  const m = Math.round(sec / 60);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}

// ---------- Streak (2x1) ----------

export interface StreakProps extends WidgetTheme {
  value: string;
  unit: string;
  caption: string;
  active: boolean;
}

export function buildStreakProps(
  input: {
    streak: number;
    best: number;
    trainedThisWeek: boolean;
  } & WidgetTheme,
): StreakProps {
  const { streak, best, trainedThisWeek } = input;
  let caption = 'Train this week to start one';
  if (streak > 0 && !trainedThisWeek) caption = 'Train this week to keep it';
  else if (streak > 0 && streak >= best) caption = 'Personal best';
  else if (streak > 0) caption = `Best ${best} ${plural(best, 'week')}`;
  return {
    value: String(streak),
    unit: plural(streak, 'week'),
    caption,
    active: streak > 0,
    ...themeOf(input),
  };
}

// ---------- Month calendar (4x2) ----------

/** Bump when props change shape: the layout ignores snapshots of another version. */
export const MONTH_PROPS_VERSION = 2;

export interface MonthCell {
  /** Empty string for a leading/trailing blank. */
  label: string;
  trained: boolean;
  isToday: boolean;
  future: boolean;
}

export interface MonthProps extends WidgetTheme {
  v: number;
  title: string;
  count: string;
  /** "workouts". */
  countLabel: string;
  /** Quiet extra lines: time trained, then volume. Empty before the first workout. */
  facts: string[];
  weekdayLetters: string[];
  /** Rows of 7, Monday first. */
  weeks: MonthCell[][];
}

export function buildMonthProps(
  input: {
    monthStart: number;
    trainedDates: number[];
    workouts: number;
    durationSec: number;
    volume: number;
    now: number;
    hideWeights: boolean;
    formatVolume: (kg: number) => string;
  } & WidgetTheme,
): MonthProps {
  const start = new Date(input.monthStart);
  const daysInMonth = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
  const lead = (start.getDay() + 6) % 7; // Monday-first offset
  const today = new Date(input.now);
  const sameMonth =
    today.getFullYear() === start.getFullYear() && today.getMonth() === start.getMonth();
  const trained = new Set(input.trainedDates);
  const blank: MonthCell = { label: '', trained: false, isToday: false, future: false };

  const cells: MonthCell[] = [];
  for (let i = 0; i < lead; i++) cells.push(blank);
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({
      label: String(d),
      trained: trained.has(d),
      isToday: sameMonth && today.getDate() === d,
      future: sameMonth && d > today.getDate(),
    });
  }
  while (cells.length % 7 !== 0) cells.push(blank);
  const weeks: MonthCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));

  return {
    v: MONTH_PROPS_VERSION,
    title: MONTHS[start.getMonth()],
    count: String(input.workouts),
    countLabel: plural(input.workouts, 'workout'),
    facts: [
      ...(input.durationSec > 0 ? [formatWidgetDuration(input.durationSec)] : []),
      ...(input.volume > 0 && !input.hideWeights ? [input.formatVolume(input.volume)] : []),
    ],
    weekdayLetters: [...WEEK_LETTERS],
    weeks,
    ...themeOf(input),
  };
}

// ---------- Volume chart (2x2) ----------

export interface VolumeBar {
  /** 0..1 of the biggest day; trained days get at least a sliver. */
  ratio: number;
  letter: string;
  isToday: boolean;
  /** Later this week: no bar yet, letter faint. */
  future: boolean;
}

export interface VolumeChartProps extends WidgetTheme {
  total: string;
  caption: string;
  /** "▲ 2.1k kg" vs last week up to the same moment; '' without last-week data. */
  delta: string;
  up: boolean;
  bars: VolumeBar[];
}

/**
 * This week Monday→Sunday, the same window as This week, Next workout and
 * the app's weekly volume (Progress, Profile), so the totals agree. The delta
 * is to-date like Month: Wednesday against last Wednesday, never a part week
 * against a whole one.
 */
export function buildVolumeChartProps(
  input: {
    /** Working volume (kg) per day, Monday first. */
    dailyVolume: number[];
    todayIndex: number;
    /** Last week's volume up to the same weekday and time. */
    lastWeekToDate: number;
    hideWeights: boolean;
    formatVolume: (kg: number) => string;
  } & WidgetTheme,
): VolumeChartProps {
  const max = Math.max(0, ...input.dailyVolume);
  const total = input.dailyVolume.reduce((a, b) => a + b, 0);
  return {
    total: input.hideWeights ? 'Volume' : input.formatVolume(total),
    caption: 'This week',
    delta: input.hideWeights ? '' : formatDelta(total, input.lastWeekToDate, input.formatVolume),
    up: total >= input.lastWeekToDate,
    bars: input.dailyVolume.map((v, i) => ({
      ratio: max > 0 && v > 0 ? Math.max(0.08, v / max) : 0,
      letter: WEEK_LETTERS[i] ?? '',
      isToday: i === input.todayIndex,
      future: i > input.todayIndex,
    })),
    ...themeOf(input),
  };
}

// ---------- Routines (4x3) ----------

export interface RoutineTile {
  name: string;
  /** "Today", "Friday", "Last 4 Dec" or ''. */
  caption: string;
  isToday: boolean;
  url: string;
}

export interface RoutinesProps extends WidgetTheme {
  title: string;
  /** Today's routine, then the plan's next ones, then most recently trained. */
  items: RoutineTile[];
  empty: string | null;
}

export function buildRoutinesProps(
  input: {
    routines: { id: number; name: string; lastAt: number | null }[];
    /** The plan's sessions from today on, soonest first. */
    upcoming: { at: number; templateId: number | null; name: string }[];
    now: number;
    /** "today", "Friday", "4 Dec". */
    dayLabel: (at: number, now: number) => string;
  } & WidgetTheme,
): RoutinesProps {
  const { now, dayLabel } = input;
  const items: RoutineTile[] = [];
  const seen = new Set<number>();
  const add = (id: number, name: string, caption: string, isToday: boolean) => {
    if (seen.has(id)) return;
    seen.add(id);
    items.push({ name, caption, isToday, url: WIDGET_LINKS.routine(id) });
  };
  for (const u of input.upcoming) {
    if (u.templateId == null) continue;
    const day = dayLabel(u.at, now);
    add(u.templateId, u.name, day.charAt(0).toUpperCase() + day.slice(1), day === 'today');
  }
  for (const r of input.routines) {
    const day = r.lastAt != null ? dayLabel(r.lastAt, now) : '';
    add(r.id, r.name, day === 'today' ? 'Done today' : day ? `Last ${day}` : '', false);
  }
  return {
    title: 'Routines',
    items: items.slice(0, 6),
    empty: items.length === 0 ? 'Create a routine in Incline' : null,
    ...themeOf(input),
  };
}
