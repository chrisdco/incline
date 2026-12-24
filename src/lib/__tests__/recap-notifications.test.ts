import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Request = {
  identifier: string;
  content: { body: string };
  trigger: { type: string; date?: number };
};
const scheduled = new Map<string, Request>();

vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('@/lib/notifications/core', () => ({
  cancelNotification: async (id: string) => void scheduled.delete(id),
  prepareNotifications: async () => ({
    SchedulableTriggerInputTypes: { WEEKLY: 'weekly', DATE: 'date' },
    scheduleNotificationAsync: async (r: Request) => void scheduled.set(r.identifier, r),
  }),
}));

import { syncWeeklyDigestSchedule } from '@/lib/notifications/digest';
import { recappedMonth, syncMonthlyRecapSchedule } from '@/lib/notifications/recap';

const prefs = { enabled: true, hour: 18, minute: 30, body: '3 sessions this week' };

describe('weekly digest schedule', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    scheduled.clear();
  });
  afterEach(() => vi.useRealTimers());

  const sync = async (now: Date, p = prefs) => {
    vi.setSystemTime(now);
    await syncWeeklyDigestSchedule(p);
    return [...scheduled.values()].sort((a, b) => (a.trigger.date ?? 0) - (b.trigger.date ?? 0));
  };

  it("quotes this week's numbers on this Sunday only", async () => {
    const all = await sync(new Date(2026, 11, 23, 9)); // Wednesday
    expect(all[0].trigger).toMatchObject({ type: 'date', date: new Date(2026, 11, 27, 18, 30).getTime() });
    expect(all[0].content.body).toBe(prefs.body);
    expect(all.length).toBeGreaterThan(1);
    expect(all.slice(1).every((r) => r.trigger.type === 'date' && r.content.body !== prefs.body)).toBe(true);
    expect(all[1].trigger.date).toBe(new Date(2027, 0, 3, 18, 30).getTime());
  });

  it("does not carry this week's numbers to next Sunday once today's digest has fired", async () => {
    const all = await sync(new Date(2026, 11, 27, 20)); // Sunday evening
    expect(all[0].trigger.date).toBe(new Date(2027, 0, 3, 18, 30).getTime());
    expect(all.some((r) => r.content.body === prefs.body)).toBe(false);
  });

  it('syncing again replaces the schedule, and turning it off clears it', async () => {
    const now = new Date(2026, 11, 23, 9);
    const first = await sync(now);
    expect(await sync(now)).toHaveLength(first.length);
    expect(await sync(now, { ...prefs, enabled: false })).toHaveLength(0);
  });
});

describe('monthly recap schedule', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    scheduled.clear();
  });
  afterEach(() => vi.useRealTimers());

  const month = (d: Date) => recappedMonth(d, 18, 30);

  it('sums up the month that is ending, not the one before it', () => {
    expect(month(new Date(2026, 11, 23))).toBe(new Date(2026, 11, 1).getTime());
    // On the 1st, last month is news until the notification has fired.
    expect(month(new Date(2027, 0, 1, 9))).toBe(new Date(2026, 11, 1).getTime());
    expect(month(new Date(2027, 0, 1, 19))).toBe(new Date(2027, 0, 1).getTime());
  });

  it('says those numbers once', async () => {
    vi.setSystemTime(new Date(2026, 11, 23, 9));
    await syncMonthlyRecapSchedule({ ...prefs, body: '12 sessions' });
    const all = [...scheduled.values()].sort((a, b) => a.trigger.date! - b.trigger.date!);
    expect(all.map((r) => r.content.body === '12 sessions')).toEqual([true, ...Array(all.length - 1).fill(false)]);
    expect(all.slice(0, 2).map((r) => r.trigger.date)).toEqual([
      new Date(2027, 0, 1, 18, 30).getTime(),
      new Date(2027, 1, 1, 18, 30).getTime(),
    ]);
  });
});
