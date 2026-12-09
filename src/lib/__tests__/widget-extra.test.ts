import { describe, expect, it } from 'vitest';

import {
  buildMonthProps,
  buildQuickStartProps,
  buildRoutinesProps,
  buildStreakProps,
  buildVolumeChartProps,
  formatDelta,
  formatWidgetDuration,
} from '@/lib/widgets/build-extra';
import { PLACEHOLDER_THEME } from '@/lib/widgets/placeholder';

const palettes = PLACEHOLDER_THEME;
const NOW = new Date(2026, 9, 22, 18, 40).getTime(); // Thu 22 Oct 2026
const kg = (v: number) => `${v} kg`;

describe('widget extras', () => {
  it('quick start resumes a running session instead of starting another', () => {
    const resume = buildQuickStartProps({ activeSessionId: 7, todayName: 'Push', ...palettes });
    expect(resume.url).toBe('incline:///session/7');
    expect(resume.resume).toBe(true);
    const start = buildQuickStartProps({ activeSessionId: null, todayName: 'Push', ...palettes });
    expect(start.url).toBe('incline:///start');
    expect(start.eyebrow).toBe('Today · Push');
  });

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
      prevWorkouts: 1,
      prevDurationSec: 7200,
      prevVolume: 0,
      now: NOW,
      formatVolume: kg,
      ...palettes,
    });
    expect(props.title).toBe('October');
    expect(props.weeks[0].slice(0, 4).map((c) => c.label)).toEqual(['', '', '', '1']);
    expect(props.weeks.every((w) => w.length === 7)).toBe(true);
    const flat = props.weeks.flat();
    expect(flat.find((c) => c.label === '22')).toEqual({ label: '22', trained: true, isToday: true });
    expect(props.stats.map((s) => s.delta)).toEqual(['▲ 1', '▼ 30m', '']);
  });

  it('volume bars cover this week Monday first, with a to-date delta', () => {
    // Thursday (index 3): Fri–Sun are still to come.
    const props = buildVolumeChartProps({
      dailyVolume: [0, 100, 0, 200, 0, 0, 0],
      todayIndex: 3,
      lastWeekToDate: 250,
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
      buildVolumeChartProps({ dailyVolume: [0, 0, 0, 0, 0, 0, 0], todayIndex: 0, lastWeekToDate: 0, formatVolume: kg, ...palettes }).delta,
    ).toBe('');
  });

  it('routines stay a flat list, newest-trained first, capped at six', () => {
    const many = Array.from({ length: 8 }, (_, i) => ({ id: i + 1, name: `R${i + 1}` }));
    const props = buildRoutinesProps({ routines: many, ...palettes });
    expect(props.items).toHaveLength(6);
    expect(props.items[0]).toEqual({ name: 'R1', url: 'incline:///workout/1' });
    expect(props.empty).toBeNull();
    expect(buildRoutinesProps({ routines: [], ...palettes }).empty).toBe('Create a routine in Incline');
  });

  it('quick start falls back to a short title', () => {
    const start = buildQuickStartProps({ activeSessionId: null, todayName: null, ...palettes });
    expect([start.title, start.shortTitle]).toEqual(['Start workout', 'Start']);
    const resume = buildQuickStartProps({ activeSessionId: 3, todayName: null, ...palettes });
    expect([resume.title, resume.shortTitle]).toEqual(['Resume workout', 'Resume']);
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
      prevWorkouts: 0,
      prevDurationSec: 0,
      prevVolume: 0,
      now: NOW,
      formatVolume: kg,
      ...palettes,
    });
    const routines = buildRoutinesProps({ routines: [{ id: 1, name: 'A' }], ...palettes });
    const bars = buildVolumeChartProps({ dailyVolume: [0, 0, 0, 0, 0, 0, 0], todayIndex: 2, lastWeekToDate: 0, formatVolume: kg, ...palettes });
    expect([month, routines, bars].flatMap((p) => nestedNullPaths(p))).toEqual([]);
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
