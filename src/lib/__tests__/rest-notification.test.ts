/**
 * The rest alert against a pretend phone whose calls take time, which is
 * where the real one goes wrong: a Skip that overtakes the scheduling.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const phone = vi.hoisted(() => ({
  scheduled: null as number | null,
  permission: Promise.resolve() as Promise<void>,
}));
const slow = () => new Promise<void>((r) => setTimeout(r, 1));

vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('@/lib/notifications/core', () => ({
  prepareNotifications: async () => {
    await phone.permission;
    return {
      SchedulableTriggerInputTypes: { DATE: 'date' },
      scheduleNotificationAsync: async (n: { trigger: { date: Date } }) => {
        await slow();
        phone.scheduled = n.trigger.date.getTime();
      },
    };
  },
  cancelNotification: async () => {
    await slow();
    phone.scheduled = null;
  },
}));

import { cancelRestCompleteNotification, scheduleRestCompleteNotification } from '@/lib/rest-notification';

const START = Date.UTC(2026, 9, 5, 18);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(START);
  phone.scheduled = null;
  phone.permission = Promise.resolve();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('rest alert', () => {
  it('skipped right after it started: no alert comes', async () => {
    void scheduleRestCompleteNotification(90);
    await cancelRestCompleteNotification();
    await new Promise((r) => setTimeout(r, 20));
    expect(phone.scheduled).toBeNull();
  });

  it('two sets ticked quickly: the alert is for the second rest', async () => {
    void scheduleRestCompleteNotification(180);
    await scheduleRestCompleteNotification(60);
    expect(phone.scheduled).toBe(START + 60_000);
  });

  it('the first rest waits for the permission question: the alert still matches the bar', async () => {
    let allow!: () => void;
    phone.permission = new Promise((r) => { allow = r; });
    const done = scheduleRestCompleteNotification(90);
    vi.setSystemTime(START + 12_000);
    allow();
    await done;
    expect(phone.scheduled).toBe(START + 90_000);
  });
});
