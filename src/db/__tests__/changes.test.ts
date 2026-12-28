import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { emitRowChanged, emitTablesChanged, holdRowEvents, onTablesChanged } from '../changes';

let heard: string[][] = [];
let off = () => {};
beforeEach(() => {
  vi.useFakeTimers();
  heard = [];
  off = onTablesChanged((tables) => heard.push([...tables].sort()));
});
afterEach(() => {
  vi.runAllTimers();
  off();
  vi.useRealTimers();
});

it('a sync writing for two seconds reloads screens about ten times a second, and once at the end', () => {
  for (let ms = 0; ms < 2000; ms++) {
    emitRowChanged(ms === 1999 ? 'workout_logs' : 'set_entries');
    vi.advanceTimersByTime(1);
  }
  vi.runAllTimers();
  expect(heard.length).toBeGreaterThan(10);
  expect(heard.length).toBeLessThanOrEqual(21);
  expect(heard.at(-1)).toContain('workout_logs');
});

it('a commit is heard at once, together with its own row events', () => {
  emitRowChanged('set_entries');
  emitTablesChanged(['set_entries', 'sync_outbox']);
  emitTablesChanged(['kv']);
  vi.advanceTimersByTime(0);
  expect(heard).toEqual([['kv', 'set_entries', 'sync_outbox']]);
  vi.runAllTimers();
  expect(heard).toHaveLength(1);
});

it('a long write is quiet until it is done; other tables are still heard', () => {
  const release = holdRowEvents(['exercises']);
  for (let ms = 0; ms < 1000; ms++) {
    emitRowChanged('exercises');
    if (ms === 500) emitRowChanged('workout_logs');
    vi.advanceTimersByTime(1);
  }
  expect(heard).toEqual([['workout_logs']]);
  expect(release()).toBe(true);
  emitTablesChanged(['exercises']);
  vi.runAllTimers();
  expect(heard).toEqual([['workout_logs'], ['exercises']]);
  emitRowChanged('exercises');
  vi.runAllTimers();
  expect(heard).toHaveLength(3);
});
