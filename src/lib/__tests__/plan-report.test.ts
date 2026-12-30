import { describe, expect, it } from 'vitest';

import { planReport, planWeekOf, recordsInPlan, type ReportSet } from '@/contracts/plans/plan-report';
import type { PlanDay } from '@/contracts/plans/plan-progress';

const DAY = 86_400_000;
const start = new Date(2026, 10, 2).getTime(); // a Monday, local midnight
const at = (d: number) => start + d * DAY + 18 * 3_600_000;

const day = (week: number, d: number, status: PlanDay['status'], movedFrom: number | null = null): PlanDay => ({
  date: start + d * DAY,
  week,
  day: 1,
  status,
  key: `${week}#${d}`,
  movedFrom,
  planned: 'Push',
  did: status === 'done' ? 'Push' : null,
});

const progress = (week: number, days: PlanDay[], pauses: number[] = [], finished = false) => ({
  days,
  week,
  totalWeeks: 6,
  finished,
  started: true,
  startsOn: start,
  endsOn: start + 6 * 7 * DAY - 1,
  pauses,
});

const phases = [1, 2, 3, 4, 5, 6].map((w) => ({ week: w, phase: (w <= 2 ? 'base' : w <= 5 ? 'build' : 'deload') as 'base' | 'build' | 'deload' }));

const set = (key: string, d: number, kg: number, reps = 5, primary = 'chest'): ReportSet => ({
  key,
  name: key,
  at: at(d),
  weightKg: kg,
  reps,
  primary,
  secondary: ['triceps'],
});

describe('planWeekOf', () => {
  it('maps days to plan weeks and skips paused weeks', () => {
    const p = { startsOn: start, pauses: [start + 7 * DAY], totalWeeks: 6 };
    expect(planWeekOf(at(0), p)).toBe(1);
    expect(planWeekOf(at(6), p)).toBe(1);
    expect(planWeekOf(at(8), p)).toBeNull(); // paused calendar week
    expect(planWeekOf(at(15), p)).toBe(2);
    expect(planWeekOf(start - DAY, p)).toBeNull();
  });
});

describe('recordsInPlan', () => {
  it('counts a lift only when it beat its own pre-plan best', () => {
    const sets = [set('bench', -10, 80), set('bench', 3, 85), set('row', 3, 60), set('squat', -10, 120), set('squat', 3, 110)];
    expect(recordsInPlan(sets, start, at(40)).map((r) => r.name)).toEqual(['bench']);
  });
});

describe('planReport', () => {
  it('is not ready in week 1 of a running plan', () => {
    const r = planReport({ progress: progress(1, [day(1, 0, 'done')]), phases, experience: 'intermediate', lifts: [], sets: [], bodyweight: [], now: at(2) });
    expect(r.ready).toBe(false);
    expect(r.summary).toMatch(/Too early/);
  });

  it('counts adherence per phase with skips and moves, and summarises', () => {
    const days = [day(1, 0, 'done'), day(1, 2, 'done', start + DAY), day(2, 7, 'missed'), day(2, 9, 'skipped'), day(3, 14, 'done'), day(3, 16, 'upcoming')];
    const r = planReport({
      progress: progress(3, days),
      phases,
      experience: 'intermediate',
      lifts: [{ key: 'bench', name: 'Bench', status: 'no_target', startE1rm: 100, bestE1rm: 105, targetE1rm: null, expectedE1rm: null, fraction: null }],
      sets: [set('bench', -10, 80), set('bench', 3, 85), set('bench', 15, 85)],
      bodyweight: [{ at: at(0), kg: 80 }, { at: at(15), kg: 79 }],
      now: at(15),
    });
    expect(r.ready).toBe(true);
    expect(r.final).toBe(false);
    expect(r.adherence).toMatchObject({ done: 3, due: 4, skipped: 1, moved: 1, missed: 1 });
    expect(r.adherence.byPhase.map((p) => [p.phase, p.done, p.due])).toEqual([['base', 2, 3], ['build', 1, 1]]);
    expect(r.lifts[0]).toMatchObject({ changeKg: 5, changePct: 5 });
    expect(r.records.count).toBe(1);
    expect(r.bodyweight).toEqual({ startKg: 80, endKg: 79, changeKg: -1 });
    const base = r.muscles!.find((m) => m.phase === 'base')!.muscles.find((m) => m.muscle === 'chest')!;
    expect(base.avg).toBe(0.5); // one set over two base weeks
    expect(base.status).toBe('below');
    expect(r.summary).toBe('So far: week 3 of 6. 3 of 4 sessions (mostly kept), Bench up 5 kg e1RM (5%), 1 record, bodyweight -1 kg.');
  });

  it('writes the sentence in lb for someone who lifts in lb', () => {
    const input = {
      progress: progress(3, []),
      phases,
      experience: 'intermediate' as const,
      lifts: [{ key: 'bench', name: 'Bench', status: 'no_target' as const, startE1rm: 90.72, bestE1rm: 95.25, targetE1rm: null, expectedE1rm: null, fraction: null }],
      sets: null,
      bodyweight: [{ at: at(0), kg: 80 }, { at: at(15), kg: 79 }],
      now: at(15),
    };
    expect(planReport({ ...input, unit: 'imperial' }).summary).toBe('So far: week 3 of 6. Bench up 9.9 lb e1RM (5%), bodyweight -2.2 lb.');
    expect(planReport(input).summary).toBe('So far: week 3 of 6. Bench up 4.5 kg e1RM (5%), bodyweight -1 kg.');
  });

  it('does not judge volume in a deload phase', () => {
    const r = planReport({ progress: progress(6, [], [], true), phases, experience: 'intermediate', lifts: [], sets: [], bodyweight: [], now: at(45) });
    expect(r.final).toBe(true);
    expect(r.muscles!.find((m) => m.phase === 'deload')!.muscles.every((m) => m.status === null)).toBe(true);
    expect(r.summary).toBe('Plan done: 6 weeks.');
  });
});
