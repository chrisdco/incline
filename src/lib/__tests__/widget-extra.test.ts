import { describe, expect, it } from 'vitest';

import {
  buildMonthProps,
  buildRoutinesProps,
  buildStreakProps,
  buildVolumeChartProps,
  formatDelta,
  formatWidgetDuration,
} from '@/lib/widgets/build-extra';
import { buildThisWeekProps } from '@/lib/widgets/build-this-week';
import { buildTodayProps, dayLabel } from '@/lib/widgets/build-today';
import { PLACEHOLDER_THEME } from '@/lib/widgets/placeholder';

const palettes = PLACEHOLDER_THEME;
const NOW = new Date(2026, 9, 22, 18, 40).getTime(); // Thu 22 Oct 2026
const kg = (v: number) => `${v} kg`;

describe('widget extras', () => {
  it('streak caption says what keeps it alive', () => {
    expect(buildStreakProps({ streak: 0, best: 3, trainedThisWeek: false, ...palettes }).caption).toBe(
      'Train this week to start one',
    );
    expect(buildStreakProps({ streak: 4, best: 9, trainedThisWeek: false, ...palettes }).caption).toBe(
      'Train this week to keep it',
    );
    expect(buildStreakProps({ streak: 9, best: 9, trainedThisWeek: true, ...palettes }).caption).toBe('Personal best');
    expect(buildStreakProps({ streak: 1, best: 1, trainedThisWeek: true, ...palettes }).unit).toBe('week');
  });

  it('month grid is Monday-first with trained days and today marked', () => {
    const props = buildMonthProps({
      monthStart: new Date(2026, 9, 1).getTime(), // Thu
      trainedDates: [1, 22],
      workouts: 2,
      durationSec: 5400,
      volume: 1000,
      now: NOW,
      hideWeights: false,
      formatVolume: kg,
      ...palettes,
    });
    expect(props.title).toBe('October');
    expect(props.weeks[0].slice(0, 4).map((c) => c.label)).toEqual(['', '', '', '1']);
    expect(props.weeks.every((w) => w.length === 7)).toBe(true);
    const flat = props.weeks.flat();
    expect(flat.find((c) => c.label === '22')).toEqual({ label: '22', trained: true, isToday: true, future: false });
    expect(flat.find((c) => c.label === '23')?.future).toBe(true);
    expect([props.count, props.countLabel, props.facts]).toEqual(['2', 'workouts', ['1h 30m', '1000 kg']]);
  });

  it('volume bars cover this week Monday first, with a to-date delta', () => {
    // Thursday (index 3): Fri–Sun are still to come.
    const props = buildVolumeChartProps({
      dailyVolume: [0, 100, 0, 200, 0, 0, 0],
      todayIndex: 3,
      lastWeekToDate: 250,
      hideWeights: false,
      formatVolume: kg,
      ...palettes,
    });
    expect(props.total).toBe('300 kg');
    expect(props.caption).toBe('This week');
    expect(props.delta).toBe('▲ 50 kg');
    expect(props.up).toBe(true);
    expect(props.bars.map((b) => b.letter).join('')).toBe('MTWTFSS');
    expect(props.bars[3]).toEqual({ ratio: 1, letter: 'T', isToday: true, future: false });
    expect(props.bars[1].ratio).toBe(0.5);
    expect(props.bars.map((b) => b.future)).toEqual([false, false, false, false, true, true, true]);
    expect(
      buildVolumeChartProps({ dailyVolume: [0, 0, 0, 0, 0, 0, 0], todayIndex: 0, lastWeekToDate: 0, hideWeights: false, formatVolume: kg, ...palettes }).delta,
    ).toBe('');
  });

  it('hidden weights leave volume off the month and volume widgets', () => {
    const month = buildMonthProps({
      monthStart: new Date(2026, 9, 1).getTime(), trainedDates: [1], workouts: 1, durationSec: 5400, volume: 1000,
      now: NOW, hideWeights: true, formatVolume: kg, ...palettes,
    });
    expect(month.facts).toEqual(['1h 30m']);
    const bars = buildVolumeChartProps({ dailyVolume: [9, 0, 0, 0, 0, 0, 0], todayIndex: 1, lastWeekToDate: 5, hideWeights: true, formatVolume: kg, ...palettes });
    expect([bars.total, bars.delta]).toEqual(['Volume', '']);
  });

  it("routines put today's first, then the plan's next, then the last trained, capped at six", () => {
    const routines = Array.from({ length: 6 }, (_, i) => ({ id: i + 1, name: `R${i + 1}`, lastAt: i === 0 ? new Date(2026, 9, 4).getTime() : null }));
    const upcoming = [
      { at: new Date(2026, 9, 22).getTime(), templateId: 3, name: 'R3' },
      { at: new Date(2026, 9, 24).getTime(), templateId: 9, name: 'R9' },
      { at: new Date(2026, 9, 26).getTime(), templateId: 3, name: 'R3' },
    ];
    const props = buildRoutinesProps({ routines, upcoming, now: NOW, dayLabel, ...palettes });
    expect(props.items.map((i) => i.name)).toEqual(['R3', 'R9', 'R1', 'R2', 'R4', 'R5']);
    expect(props.items[0]).toEqual({ name: 'R3', caption: 'Today', isToday: true, url: 'incline:///workout/3' });
    expect(props.items.slice(1, 4).map((i) => i.caption)).toEqual(['Saturday', 'Last 4 Oct', '']);
    expect(props.empty).toBeNull();
    expect(buildRoutinesProps({ routines: [], upcoming: [], now: NOW, dayLabel, ...palettes }).empty).toBe('Create a routine in Incline');
  });

  it('formats deltas and durations compactly', () => {
    expect(formatDelta(5, 5, String)).toBe('');
    expect(formatDelta(3, 0, String)).toBe('');
    expect(formatWidgetDuration(45 * 60)).toBe('45m');
    expect(formatWidgetDuration(16 * 3600 + 35 * 60)).toBe('16h 35m');
  });
});

/** Nulls inside arrays crash the native Widget constructor on launch (alpha 3). */
function nestedNullPaths(value: unknown, path = '', inArray = false): string[] {
  if (value === null) return inArray ? [path] : [];
  if (Array.isArray(value)) return value.flatMap((v, i) => nestedNullPaths(v, `${path}[${i}]`, true));
  if (typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).flatMap(([k, v]) =>
      nestedNullPaths(v, `${path}.${k}`, inArray),
    );
  }
  return [];
}

describe('widget props are safe for the native bridge', () => {
  it('never put null inside an array', () => {
    const month = buildMonthProps({
      monthStart: new Date(2026, 9, 1).getTime(),
      trainedDates: [],
      workouts: 0,
      durationSec: 0,
      volume: 0,
      now: NOW,
      hideWeights: false,
      formatVolume: kg,
      ...palettes,
    });
    const routines = buildRoutinesProps({ routines: [{ id: 1, name: 'A', lastAt: null }], upcoming: [], now: NOW, dayLabel, ...palettes });
    const today = buildTodayProps({
      now: NOW, active: null, plan: null, done: null, next: null, suggested: null, hasHistory: true, hideWeights: false,
      today: { id: 1, name: 'A', minutes: 0, lifts: [{ name: 'Dips', sets: 3, weightKg: 0, reps: 0, unit: 'metric' }] },
      unitFor: () => 'metric', showTilt: false, formatTime: () => '', ...palettes,
    });
    const week = buildThisWeekProps({
      sessionsThisWeek: 0, weeklyGoal: 0, goalMet: false, trainedDays: [], plannedDays: null, todayIndex: 0, streak: 0,
      plan: { name: 'P', week: 1, phases: ['base'] }, ...palettes,
    });
    const bars = buildVolumeChartProps({ dailyVolume: [0, 0, 0, 0, 0, 0, 0], todayIndex: 2, lastWeekToDate: 0, hideWeights: false, formatVolume: kg, ...palettes });
    expect([month, routines, bars, today, week].flatMap((p) => nestedNullPaths(p))).toEqual([]);
  });
});

describe('widget theme', () => {
  it('placeholder theme equals the default-accent theme', async () => {
    const { widgetTheme } = await import('@/lib/widgets/palette');
    const { DEFAULT_ACCENT } = await import('@/styles/tokens');
    expect(PLACEHOLDER_THEME).toEqual(widgetTheme(DEFAULT_ACCENT));
  });

  it('every scale value sits on the 4 pt grid or the app type scale', async () => {
    const { WIDGET_UI } = await import('@/lib/widgets/scale');
    const { type, ...spacing } = WIDGET_UI;
    for (const v of Object.values(spacing)) expect(v % 4).toBe(0);
    for (const v of Object.values(type)) expect([11, 12, 14, 16, 18, 20, 24, 30, 34]).toContain(v);
  });

  // Classic accents, like accent-contrast.test.ts (aurora skins tint their own surfaces).
  it('accent text and fill labels clear 4.5:1 for every classic accent', async () => {
    const { widgetPalettes } = await import('@/lib/widgets/palette');
    const { ACCENT_TOKENS } = await import('@/styles/tokens');
    const lum = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => {
        const v = parseInt(hex.slice(i, i + 2), 16) / 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (a: string, b: string) => {
      const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
      return (x + 0.05) / (y + 0.05);
    };
    for (const accent of (Object.keys(ACCENT_TOKENS) as (keyof typeof ACCENT_TOKENS)[]).filter((a) => !ACCENT_TOKENS[a].aurora)) {
      for (const c of Object.values(widgetPalettes(accent))) {
        expect(ratio(c.primaryText, c.card), `${accent} primaryText`).toBeGreaterThanOrEqual(4.5);
        expect(ratio(c.onPrimary, c.primary), `${accent} onPrimary`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
