import { describe, expect, it } from 'vitest';

import {
  liftDays,
  liftFrequency,
  progressOverview,
  rangeStart,
  recordTimeline,
  repBests,
  repMix,
  type LiftSet,
} from '@/contracts/progress/exercise-progress';
import { layoutFrom, moveSection, resolveSections, sanitizeSectionLayouts, toggleSection } from '@/contracts/layout/sections';

const TODAY = '2026-12-09';
const sets: LiftSet[] = [
  { date: '2026-06-01', weightKg: 80, reps: 5 },
  { date: '2026-08-01', weightKg: 85, reps: 5 },
  { date: '2026-10-01', weightKg: 90, reps: 5 },
  { date: '2026-10-01', weightKg: 70, reps: 12 },
  { date: '2026-11-20', weightKg: 95, reps: 3 },
  { date: '2026-12-01', weightKg: 92.5, reps: 6 },
];

describe('exercise progress', () => {
  it('ranges start N-1 days back; all has no start', () => {
    expect(rangeStart('1m', TODAY)).toBe('2026-11-10');
    expect(rangeStart('all', TODAY)).toBeNull();
  });

  it('groups by day keeping the best e1RM set', () => {
    const days = liftDays(sets);
    expect(days).toHaveLength(5);
    const oct = days.find((d) => d.date === '2026-10-01')!;
    expect(oct.sets).toBe(2);
    expect(oct.bestWeightKg).toBe(90);
    expect(oct.mostReps).toBe(12);
  });

  it('compares best e1RM with the window before the range', () => {
    const o = progressOverview(liftDays(sets), '3m', TODAY);
    expect(o.sessions).toBe(3);
    expect(o.compareE1rm).toBeCloseTo(85 * (1 + 5 / 30), 1);
    expect(o.changeKg).toBeGreaterThan(0);
  });

  it('has no comparison when nothing came before', () => {
    const o = progressOverview(liftDays(sets.slice(-1)), '1m', TODAY);
    expect(o.compareE1rm).toBeNull();
    expect(o.changeKg).toBeNull();
  });

  it('rep bests count sets with at least N reps and flag gains', () => {
    const rows = repBests(sets, '3m', TODAY);
    const five = rows.find((r) => r.reps === 5)!;
    expect(five.weightKg).toBe(92.5);
    expect(five.gainKg).toBe(7.5);
    expect(rows.find((r) => r.reps === 1)!.weightKg).toBe(95);
  });

  it('rep mix shares add up', () => {
    const mix = repMix(sets, 'all', TODAY);
    expect(mix.reduce((n, s) => n + s.sets, 0)).toBe(6);
    expect(mix.find((s) => s.id === 'mid')!.sets).toBe(2);
  });

  it('records skip the first session and come newest first', () => {
    const r = recordTimeline(liftDays(sets), 'all', TODAY);
    expect(r[0]!.date).toBe('2026-12-01');
    expect(r.map((x) => x.date)).not.toContain('2026-06-01');
  });

  it('frequency fills every week in a 1M range', () => {
    const f = liftFrequency(liftDays(sets), '1m', TODAY);
    expect(f.by).toBe('week');
    expect(f.buckets.length).toBeGreaterThanOrEqual(5);
    expect(f.buckets.reduce((n, b) => n + b.sessions, 0)).toBe(2);
  });
});

describe('section layouts', () => {
  const defs = [
    { id: 'a', label: 'A' },
    { id: 'b', label: 'B' },
    { id: 'c', label: 'C', defaultHidden: true },
  ];

  it('defaults when nothing is saved', () => {
    expect(resolveSections(defs).map((s) => [s.id, s.hidden])).toEqual([['a', false], ['b', false], ['c', true]]);
  });

  it('round-trips moves and toggles, and saves nothing for the default', () => {
    const base = resolveSections(defs);
    expect(layoutFrom(defs, base)).toBeNull();
    const moved = toggleSection(moveSection(base, 'b', -1), 'c');
    const saved = layoutFrom(defs, moved)!;
    expect(saved).toEqual({ order: ['b', 'a', 'c'], hidden: [], shown: ['c'] });
    expect(resolveSections(defs, saved).map((s) => s.id)).toEqual(['b', 'a', 'c']);
  });

  it('places a section added later at its default slot', () => {
    const saved = { order: ['b', 'a'], hidden: [], shown: [] };
    expect(resolveSections(defs, saved).map((s) => s.id)).toEqual(['b', 'a', 'c']);
  });

  it('drops junk from synced prefs', () => {
    expect(sanitizeSectionLayouts({ 'exercise.progress': { order: ['a', 1, 'a'] }, '!!': {} })).toEqual({
      'exercise.progress': { order: ['a'], hidden: [], shown: [] },
    });
  });
});
