/**
 * Weeks with a clock change are 167 or 169 hours long, so stepping by 168
 * lands on Sunday 23:00 or stops an hour short. New York 2026: clocks go
 * forward on Sunday 8 March and back on Sunday 1 November.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDbHandle } from '@/db/__tests__/sqlite-adapter';

let currentDb: TestDbHandle | null = null;
vi.mock('@/db/client', () => ({ openDatabase: async () => currentDb, openWriterDatabase: async () => currentDb }));
vi.mock('expo-crypto', async () => ({ randomUUID: (await import('node:crypto')).randomUUID }));

import { programWeekDay } from '@/coaching/program-plan';
import { formatWeekRangeLabel, startOfWeek, weekBounds } from '@/db/calc';
import { getPeriodStats, getProgressStats, getSessionsInWeek } from '@/db/queries/progress';
import { computeBestWeeklyStreak, computeWeeklyStreak } from '@/lib/consistency';

const ORIGINAL_TZ = process.env.TZ;
beforeAll(() => { process.env.TZ = 'America/New_York'; });
afterAll(() => {
  if (ORIGINAL_TZ === undefined) delete process.env.TZ;
  else process.env.TZ = ORIGINAL_TZ;
});

const local = (month: number, day: number, h = 18, min = 0) => new Date(2026, month - 1, day, h, min).getTime();
/** One workout every Wednesday from `from`, `n` weeks long. */
const wednesdays = (month: number, day: number, n: number) => Array.from({ length: n }, (_, i) => local(month, day + i * 7));

describe('weekly streak across a clock change', () => {
  it('keeps the streak in the week after the clocks go forward, before the first workout', () => {
    expect(computeWeeklyStreak(wednesdays(2, 11, 4), local(3, 9, 9))).toBe(4);
  });

  it('counts through both changes for the current and the best streak', () => {
    expect(computeWeeklyStreak(wednesdays(2, 11, 8), local(4, 3))).toBe(8);
    expect(computeBestWeeklyStreak(wednesdays(2, 11, 8))).toBe(8);
    expect(computeBestWeeklyStreak(wednesdays(10, 14, 6))).toBe(6);
  });

  it('counts back from a minute past midnight on Monday', () => {
    expect(computeWeeklyStreak(wednesdays(2, 11, 4), local(3, 16, 0, 1))).toBe(0);
    expect(computeWeeklyStreak(wednesdays(2, 11, 5), local(3, 16, 0, 1))).toBe(5);
  });
});

describe('week bounds across a clock change', () => {
  it('ends at the next local Monday, never an hour off', () => {
    expect(weekBounds(local(3, 4)).endMs).toBe(local(3, 9, 0));
    expect(weekBounds(local(10, 28)).endMs).toBe(local(11, 2, 0));
  });

  it('labels the short week Monday to Sunday', () => {
    expect(formatWeekRangeLabel(local(3, 4))).toMatch(/2\D+8$/);
  });
});

describe('plan week across a clock change', () => {
  it('moves to the next plan week on its first day', () => {
    expect(programWeekDay(local(3, 2, 0), local(3, 9, 0), 4)).toEqual({ week: 2, day: 1 });
  });
});

describe('weekly numbers from the database', () => {
  let close: () => void;
  beforeEach(async () => {
    const t = createTestDatabase();
    currentDb = t.db;
    close = t.close;
    vi.useFakeTimers({ now: local(3, 25, 20), toFake: ['Date'] });
    for (const at of wednesdays(2, 11, 7)) {
      await t.db.runAsync('INSERT INTO workout_logs (name, started_at, ended_at, created_at, updated_at) VALUES (?, ?, ?, 1, 1)', 'W', at, at + 1);
    }
  });
  afterEach(() => {
    vi.useRealTimers();
    close();
  });

  it('keeps the weeks before the change in the weekly charts', async () => {
    const stats = await getProgressStats(7);
    expect(stats.weeklyVolume.map((w) => [w.weekStart, w.sessions])).toEqual([
      ['2026-02-09', 1], ['2026-02-16', 1], ['2026-02-23', 1], ['2026-03-02', 1], ['2026-03-09', 1], ['2026-03-16', 1], ['2026-03-23', 1],
    ]);
    const period = await getPeriodStats('30d');
    expect(period.weeklyVolume.map((w) => w.sessions)).toEqual([1, 1, 1, 1, 1]);
  });

  it('counts a late Sunday workout in the week the clocks go back', async () => {
    const late = local(11, 1, 23, 30);
    await currentDb!.runAsync('INSERT INTO workout_logs (name, started_at, ended_at, created_at, updated_at) VALUES (?, ?, ?, 1, 1)', 'W', late, late + 1);
    expect(await getSessionsInWeek(startOfWeek(late))).toBe(1);
  });
});
