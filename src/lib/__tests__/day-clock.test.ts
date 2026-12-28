import { describe, expect, it, vi } from 'vitest';

import { createDayClock } from '../day-clock';

describe('the app stays open overnight', () => {
  it('says so once when the day changes, not on every look', () => {
    let at = new Date(2026, 11, 24, 23, 50).getTime();
    const clock = createDayClock(() => at);
    const newDay = vi.fn();
    clock.onNewDay(newDay);
    at += 5 * 60_000;
    clock.tick();
    expect(newDay).not.toHaveBeenCalled();
    at += clock.msToNextDay();
    clock.tick();
    clock.tick();
    expect(newDay).toHaveBeenCalledTimes(1);
    expect(new Date(clock.now()).getDate()).toBe(25);
  });

  it('screens hear every tick that moves the time, and nothing after leaving', () => {
    let at = 1000;
    const clock = createDayClock(() => at);
    const seen = vi.fn();
    const off = clock.subscribe(seen);
    clock.tick();
    expect(seen).not.toHaveBeenCalled();
    at = 2000;
    clock.tick();
    off();
    at = 3000;
    clock.tick();
    expect(seen).toHaveBeenCalledTimes(1);
  });
});
