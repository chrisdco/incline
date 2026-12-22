import { describe, expect, it } from 'vitest';

import { celebrationKind, finishCelebrationMessage } from '@/lib/finish-message';

describe('finishCelebrationMessage', () => {
  it('leaves records and short sessions to the summary itself', () => {
    expect(finishCelebrationMessage({ prCount: 2, weekSessions: 5 })).toBeNull();
    expect(finishCelebrationMessage({ prCount: 0, weekSessions: 5, short: true })).toBeNull();
  });

  it('states facts, never empty praise', () => {
    expect(finishCelebrationMessage({ prCount: 0, weekSessions: 3 })).toBe('3 workouts this week.');
    expect(finishCelebrationMessage({ prCount: 0, weekSessions: 1 })).toBe('Workout saved.');
  });
});

describe('celebrationKind', () => {
  it('treats PRs and 3+ weekly sessions as meaningful', () => {
    expect(celebrationKind({ prCount: 1, weekSessions: 1 })).toBe('meaningful');
    expect(celebrationKind({ prCount: 0, weekSessions: 3 })).toBe('meaningful');
    expect(celebrationKind({ prCount: 0, weekSessions: 1 })).toBe('normal');
    expect(celebrationKind({ prCount: 0, weekSessions: 4, short: true })).toBe('normal');
  });
});
