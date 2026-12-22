import { describe, expect, it } from 'vitest';

import { suggestNextLoad } from '../../coaching/overload';
import { buildHomeContextCards, sameHomeContextCards } from '../../lib/home-context';
import type { ProgressStats } from '../types';

describe('suggestNextLoad', () => {
  it('suggests load increase when all sets hit rep max', () => {
    const s = suggestNextLoad({
      exerciseId: 1,
      exerciseName: 'Bench',
      lastWorkingSets: [
        { weight: 80, reps: 12 },
        { weight: 80, reps: 12 },
        { weight: 80, reps: 12 },
      ],
      targetRepsMin: 8,
      targetRepsMax: 12,
      targetSets: 3,
      unit: 'metric',
    });
    expect(s?.weight).toBe(82.5);
    // What 80 × 12 predicts at 82.5, not the bottom of the range.
    expect(s?.reps).toBe(10);
    expect(s?.reasonCode).toBe('hit_rep_range_increase_load');
  });

  it('suggests rep increase before load when below max', () => {
    const s = suggestNextLoad({
      exerciseId: 1,
      exerciseName: 'Squat',
      lastWorkingSets: [
        { weight: 100, reps: 8 },
        { weight: 100, reps: 8 },
      ],
      targetRepsMin: 8,
      targetRepsMax: 12,
      targetSets: 3,
      unit: 'metric',
    });
    expect(s?.weight).toBe(100);
    expect(s?.reps).toBe(9);
    expect(s?.reasonCode).toBe('hold_weight_add_reps');
  });
});

describe('buildHomeContextCards', () => {
  const baseStats: ProgressStats = {
    totalSessions: 10,
    totalVolume: 5000,
    totalSets: 100,
    streak: 2,
    weeklyVolume: [
      { weekStart: '2026-07-28', volume: 1000, sessions: 3 },
      { weekStart: '2026-08-04', volume: 1200, sessions: 2 },
    ],
    muscleDistribution: [],
    prs: [],
    prEventCount: 0,
    lastSessionAt: Date.now() - 5 * 86_400_000,
  };

  it('caps cards and prioritizes inactivity over announcements', () => {
    const cards = buildHomeContextCards({
      stats: baseStats,
      unit: 'metric',
      weeklyGoal: 4,
      sessionsThisWeek: 2,
      goalMet: false,
      sessionsToGoal: 2,
      dismissedAnnouncementIds: [],
      announcements: [{ id: 'x', kind: 'promo', title: 'Promo', subtitle: 'Sub' }],
    });
    expect(cards.length).toBeLessThanOrEqual(2);
    expect(cards.some((c) => c.kind === 'inactivity' || c.kind === 'weekly_goal')).toBe(true);
  });

  it('sameHomeContextCards ignores object identity', () => {
    const input = {
      stats: baseStats,
      unit: 'metric' as const,
      weeklyGoal: 4,
      sessionsThisWeek: 2,
      goalMet: false,
      sessionsToGoal: 2,
      dismissedAnnouncementIds: [] as string[],
      announcements: [] as { id: string; kind: 'promo'; title: string; subtitle: string }[],
    };
    const a = buildHomeContextCards(input);
    const b = buildHomeContextCards(input);
    expect(a).not.toBe(b);
    expect(sameHomeContextCards(a, b)).toBe(true);
    expect(sameHomeContextCards(a, [])).toBe(false);
  });

  it('prioritizes coaching card when coaching lines are set', () => {
    const recentStats: ProgressStats = {
      ...baseStats,
      lastSessionAt: Date.now() - 86_400_000,
      weeklyVolume: [{ weekStart: '2026-08-04', volume: 1200, sessions: 2 }],
    };
    const cards = buildHomeContextCards({
      stats: recentStats,
      unit: 'metric',
      weeklyGoal: 0,
      sessionsThisWeek: 2,
      goalMet: true,
      sessionsToGoal: 0,
      dismissedAnnouncementIds: [],
      announcements: [],
      coachingTitle: 'Catch up a missed day?',
      coachingSubtitle: 'You missed Push.',
      coachingHref: '/(app)/program-adjust?kind=catch_up',
      now: Date.parse('2026-08-13T12:00:00'), // Wed — no Monday week report promo
    });
    expect(cards.some((c) => c.kind === 'coaching')).toBe(true);
    expect(cards[0]?.kind).toBe('coaching');
  });

  it('promotes last month report in the first two weeks with a dismiss key', () => {
    const cards = buildHomeContextCards({
      stats: baseStats,
      unit: 'metric',
      weeklyGoal: 0,
      sessionsThisWeek: 2,
      goalMet: true,
      sessionsToGoal: 0,
      dismissedAnnouncementIds: [],
      announcements: [],
      now: Date.parse('2026-09-03T12:00:00'),
    });
    const month = cards.find((c) => c.kind === 'report_month');
    expect(month?.href).toContain('monthStartMs=');
    expect(month?.dismissKey).toBe('report-month-2026-08');
    expect(month?.title).toMatch(/August/i);
  });

  it('hides monthly report after dismiss', () => {
    const cards = buildHomeContextCards({
      stats: baseStats,
      unit: 'metric',
      weeklyGoal: 0,
      sessionsThisWeek: 2,
      goalMet: true,
      sessionsToGoal: 0,
      dismissedAnnouncementIds: ['report-month-2026-08'],
      announcements: [],
      now: Date.parse('2026-09-03T12:00:00'),
    });
    expect(cards.some((c) => c.kind === 'report_month')).toBe(false);
  });
});

describe('month target card', () => {
  const stats: ProgressStats = {
    totalSessions: 20,
    totalVolume: 5000,
    totalSets: 100,
    streak: 2,
    weeklyVolume: [{ weekStart: '2026-11-30', volume: 1000, sessions: 3 }],
    muscleDistribution: [],
    prs: [],
    prEventCount: 0,
    lastSessionAt: Date.now() - 86_400_000,
  };
  const base = {
    stats,
    unit: 'metric' as const,
    weeklyGoal: 0,
    sessionsThisWeek: 0,
    goalMet: false,
    sessionsToGoal: 0,
    dismissedAnnouncementIds: [] as string[],
    announcements: [],
  };

  it('counts real months, not weekly buckets', () => {
    const cards = buildHomeContextCards({ ...base, monthSessions: { thisMonth: 5, lastMonth: 15 } });
    expect(cards.find((c) => c.kind === 'month_target')?.subtitle).toBe('11 more workouts to pass 15 sessions');
  });

  it('shows nothing without month counts or once beaten', () => {
    expect(buildHomeContextCards(base).some((c) => c.kind === 'month_target')).toBe(false);
    expect(
      buildHomeContextCards({ ...base, monthSessions: { thisMonth: 16, lastMonth: 15 } }).some((c) => c.kind === 'month_target'),
    ).toBe(false);
  });
});
