import { beforeEach, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as string[]);
vi.mock('@/lib/rest-notification', () => ({ cancelRestCompleteNotification: async () => void calls.push('alarm') }));
vi.mock('@/lib/rest-ongoing/notify', () => ({ hideRestOngoing: async () => void calls.push('notification') }));
vi.mock('@/lib/rest-saved', () => ({ saveRest: async (r: unknown) => void calls.push(`saved:${r}`) }));
vi.mock('@/db/queries', () => ({ discardWorkout: async (id: number) => {
  if (id === 99) throw new Error('busy');
  calls.push(`discard:${id}`);
} }));

import { useRestTimerStore } from '@/store/rest-timer-store';
import { discardOpenWorkout } from '../discard-open-workout';

const resting = { sessionId: 5, remaining: 60, total: 90, running: true, deadline: 1 };
beforeEach(() => {
  calls.length = 0;
  useRestTimerStore.setState(resting);
});

it('a workout deleted from Home during a rest: no alarm goes off for it later', async () => {
  await discardOpenWorkout(5);
  expect(calls).toEqual(['discard:5', 'saved:null', 'alarm', 'notification']);
  expect(useRestTimerStore.getState()).toMatchObject({ running: false, deadline: 0, total: 0 });
});

it('a delete that failed leaves the rest running', async () => {
  await expect(discardOpenWorkout(99)).rejects.toThrow('busy');
  expect(calls).toEqual([]);
  expect(useRestTimerStore.getState()).toMatchObject(resting);
});
