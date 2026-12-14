import { describe, expect, it } from 'vitest';

import { planNudges } from '@/contracts/plans/plan-nudges';

// Monday 7 Dec 2026, local midnight.
const start = new Date(2026, 11, 7).getTime();
const at = (dayOffset: number, h = 8) => {
  const d = new Date(start);
  d.setDate(d.getDate() + dayOffset);
  d.setHours(h, 0, 0, 0);
  return d.getTime();
};
// Mon/Wed/Fri for 4 weeks; week 4 named Deload so it reads as a deload week.
const slots = [1, 2, 3, 4].flatMap((week) =>
  [1, 3, 5].map((day) => ({ week, day, name: week === 4 ? `Deload ${day}` : `Day ${day}` })),
);
const base = { planName: 'Block', weeks: 4, startDay: start, slots, hour: 18, minute: 0 };

describe('planNudges', () => {
  it('schedules session days and a Sunday check-in, one per day, nothing on rest days', () => {
    const out = planNudges({ ...base, now: at(0) });
    const days = out.map((n) => n.id);
    expect(new Set(days).size).toBe(days.length);
    expect(out.filter((n) => n.kind === 'session').map((n) => new Date(n.at).getDay())).toEqual([1, 3, 5]);
    // Week 2 Monday opens Build, so it's announced as a phase start.
    expect(out.find((n) => n.kind === 'phase')?.title).toBe('Build week starts');
    const checkin = out.find((n) => n.kind === 'checkin');
    expect(new Date(checkin!.at).getDay()).toBe(0);
    expect(new Date(checkin!.at).getHours()).toBe(19);
    expect(out.find((n) => new Date(n.at).getDay() === 2)).toBeUndefined();
  });

  it('skips a reminder whose time already passed today', () => {
    const out = planNudges({ ...base, now: at(0, 20) });
    expect(out[0]!.at).toBeGreaterThan(at(0, 20));
  });

  it('announces the first session of a new phase', () => {
    const out = planNudges({ ...base, now: at(20) });
    const phase = out.find((n) => n.kind === 'phase');
    expect(phase?.title).toBe('Deload week starts');
    expect(new Date(phase!.at).getDate()).toBe(new Date(at(21)).getDate());
  });

  it('schedules nothing after the plan ends', () => {
    expect(planNudges({ ...base, now: at(28) })).toEqual([]);
  });

  it('follows the shifted calendar: moved sessions, skips and a future start', () => {
    const day = (n: number) => at(n, 0);
    const days = [
      { date: day(0), week: 1, status: 'done', planned: 'Day 1', movedFrom: null },
      // Wednesday's session was missed and now runs Thursday; Friday's slid to Saturday.
      { date: day(3), week: 1, status: 'upcoming', planned: 'Day 3', movedFrom: day(2) },
      { date: day(5), week: 1, status: 'upcoming', planned: 'Day 5', movedFrom: day(4) },
      { date: day(7), week: 2, status: 'skipped', planned: 'Day 1', movedFrom: null },
      { date: day(9), week: 2, status: 'upcoming', planned: 'Day 3', movedFrom: null },
    ];
    const out = planNudges({ ...base, now: at(2, 20), days });
    expect(out.filter((n) => n.kind !== 'checkin').map((n) => [new Date(n.at).getDay(), n.title])).toEqual([
      [4, 'Day 3'],
      [6, 'Day 5'],
      [3, 'Build week starts'],
    ]);
    expect(out[0]!.body).toContain('moved from Wed');
    // The skipped Monday gets nothing; Sunday still gets the check-in.
    expect(out.find((n) => new Date(n.at).getDay() === 1)).toBeUndefined();
    expect(out.find((n) => n.kind === 'checkin')).toBeDefined();

    const later = planNudges({ ...base, now: at(-3), days: [{ date: day(2), week: 1, status: 'upcoming', planned: 'Day 3', movedFrom: null }] });
    expect(later[0]!.body).toBe('Block starts today · Base week 1 of 4');
  });
});
