/**
 * Snapshot builders for the secondary widgets: Quick start, Streak, Month,
 * Volume chart and Routines. Pure and unit-tested, like build-next-up —
 * the widget runtime only receives these props.
 *
 * Every widget carries the deep link its tap opens (`open:` targets are
 * handled by the expo-widgets patch in patches/).
 */
import { plural, themeOf, type WidgetTheme } from './types';

export const WIDGET_LINKS = {
  home: 'incline:///',
  start: 'incline:///start',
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

// ---------- Quick start (2x1) ----------

export interface QuickStartProps extends WidgetTheme {
  eyebrow: string;
  title: string;
  /** Title once the widget is too narrow for `title` beside the action. */
  shortTitle: string;
  url: string;
  resume: boolean;
}

export function buildQuickStartProps(
  input: {
    activeSessionId: number | null;
    todayName: string | null;
  } & WidgetTheme,
): QuickStartProps {
  if (input.activeSessionId != null) {
    return {
      eyebrow: 'In progress',
      title: 'Resume workout',
      shortTitle: 'Resume',
      url: WIDGET_LINKS.session(input.activeSessionId),
      resume: true,
      ...themeOf(input),
    };
  }
  return {
    eyebrow: input.todayName ? `Today · ${input.todayName}` : 'Quick start',
    title: 'Start workout',
    shortTitle: 'Start',
    url: WIDGET_LINKS.start,
    resume: false,
    ...themeOf(input),
  };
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

// ---------- Month calendar + stats (4x2) ----------

export interface MonthCell {
  /** Empty string for a leading/trailing blank. */
  label: string;
  trained: boolean;
  isToday: boolean;
}

export interface MonthStat {
  value: string;
  label: string;
  /** '' = no comparison. */
  delta: string;
  up: boolean;
}

export interface MonthProps extends WidgetTheme {
  title: string;
  weekdayLetters: string[];
  /** Rows of 7, Monday first. */
  weeks: MonthCell[][];
  stats: MonthStat[];
}

export function buildMonthProps(
  input: {
    monthStart: number;
    trainedDates: number[];
    workouts: number;
    durationSec: number;
    volume: number;
    prevWorkouts: number;
    prevDurationSec: number;
    prevVolume: number;
    now: number;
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

  const cells: MonthCell[] = [];
  for (let i = 0; i < lead; i++) cells.push({ label: '', trained: false, isToday: false });
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({
      label: String(d),
      trained: trained.has(d),
      isToday: sameMonth && today.getDate() === d,
    });
  }
  while (cells.length % 7 !== 0) cells.push({ label: '', trained: false, isToday: false });
  const weeks: MonthCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));

  const stat = (
    cur: number,
    prev: number,
    value: string,
    label: string,
    fmt: (v: number) => string,
  ): MonthStat => ({
    value,
    label,
    delta: formatDelta(cur, prev, fmt),
    up: cur >= prev,
  });

  return {
    title: MONTHS[start.getMonth()],
    weekdayLetters: [...WEEK_LETTERS],
    weeks,
    stats: [
      stat(
        input.workouts,
        input.prevWorkouts,
        String(input.workouts),
        plural(input.workouts, 'Workout'),
        String,
      ),
      stat(
        input.durationSec,
        input.prevDurationSec,
        formatWidgetDuration(input.durationSec),
        'Duration',
        formatWidgetDuration,
      ),
      stat(
        input.volume,
        input.prevVolume,
        input.formatVolume(input.volume),
        'Volume',
        input.formatVolume,
      ),
    ],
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
    formatVolume: (kg: number) => string;
  } & WidgetTheme,
): VolumeChartProps {
  const max = Math.max(0, ...input.dailyVolume);
  const total = input.dailyVolume.reduce((a, b) => a + b, 0);
  return {
    total: input.formatVolume(total),
    caption: 'This week',
    delta: formatDelta(total, input.lastWeekToDate, input.formatVolume),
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
  url: string;
}

export interface RoutinesProps extends WidgetTheme {
  title: string;
  /** Most recently trained first; the layout picks columns and rows by size. */
  items: RoutineTile[];
  empty: string | null;
}

export function buildRoutinesProps(
  input: { routines: { id: number; name: string }[] } & WidgetTheme,
): RoutinesProps {
  const items = input.routines
    .slice(0, 6)
    .map((r) => ({ name: r.name, url: WIDGET_LINKS.routine(r.id) }));
  return {
    title: 'Routines',
    items,
    empty: items.length === 0 ? 'Create a routine in Incline' : null,
    ...themeOf(input),
  };
}
