import { describe, expect, it } from 'vitest';

import { leftOpenSince, type OpenWorkout } from '@/contracts/workout-time';

const H = 3_600_000;
const now = 1_000 * H;
const w = (x: Partial<OpenWorkout> = {}): OpenWorkout => ({ id: 1, name: 'Push', startedAt: now - 5 * H, lastSetAt: now - 4 * H, paused: false, ...x });

describe('still training?', () => {
  it('a workout is forgotten after three quiet hours', () => {
    expect(leftOpenSince(w(), now)).toBe(now - 4 * H);
    expect(leftOpenSince(w({ lastSetAt: now - 2 * H }), now)).toBeNull();
  });

  it('counts from the start when nothing was logged', () => {
    expect(leftOpenSince(w({ lastSetAt: null }), now)).toBe(now - 5 * H);
    expect(leftOpenSince(w({ lastSetAt: null, startedAt: now - H }), now)).toBeNull();
  });

  it('never asks during a pause', () => {
    expect(leftOpenSince(w({ paused: true }), now)).toBeNull();
  });
});
