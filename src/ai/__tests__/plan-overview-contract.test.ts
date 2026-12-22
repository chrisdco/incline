import { describe, expect, it } from 'vitest';

import {
  bandStatus,
  deloadWeeksFromSlots,
  fractionalSets,
  phaseSpans,
  planOverview,
  planPhases,
  planWeekWindow,
  scheduleBlocks,
  shapePlanOverview,
} from '@/contracts/plans/plan-overview';
import { addDays } from '@/contracts/plans/plan-progress';
import { shapeProgramList } from '@/contracts/plans/program-list';
import { OUTPUT_SCHEMAS } from '@/contracts/mcp/output-schemas';

// Monday 2026-11-02, local time.
const MON = new Date(2026, 10, 2).getTime();
const at = (days: number, hour = 18) => addDays(MON, days) + hour * 3_600_000;

const upperLower = (week: number, deload = false) => [
  { week, day: 1, name: deload ? 'Upper (Deload)' : 'Upper' },
  { week, day: 3, name: deload ? 'Lower (Deload)' : 'Lower' },
  { week, day: 5, name: deload ? 'Upper (Deload)' : 'Upper' },
];
const fourWeeks = [...upperLower(1), ...upperLower(2), ...upperLower(3), ...upperLower(4, true)];

describe('scheduleBlocks', () => {
  it('folds weeks with the same phase and sessions, and only those', () => {
    const blocks = scheduleBlocks(planPhases(4, fourWeeks), fourWeeks, (s) => s.name);
    expect(blocks.map((b) => [b.from, b.to, b.slots.length])).toEqual(
      planPhases(4, fourWeeks).reduce<[number, number, number][]>((out, p, i, all) => {
        const last = out[out.length - 1];
        if (last && all[i - 1]?.phase === p.phase) last[1] = p.week;
        else out.push([p.week, p.week, 3]);
        return out;
      }, []),
    );
  });
  it('keeps a week apart when a session differs, and shows a rest week', () => {
    const slots = [{ week: 1, day: 1, name: 'A' }, { week: 2, day: 1, name: 'B' }];
    const phases = [1, 2, 3].map((week) => ({ week, phase: 'build' as const }));
    expect(scheduleBlocks(phases, slots, (s) => s.name).map((b) => b.slots.length)).toEqual([1, 1, 0]);
  });
});

describe('plan phases (PLANS.md §2a)', () => {
  it('finds deload weeks from all-deload routines only', () => {
    expect(deloadWeeksFromSlots(4, fourWeeks)).toEqual([4]);
    expect(deloadWeeksFromSlots(2, [{ week: 1, name: 'Upper (Deload)' }, { week: 1, name: 'Lower' }])).toEqual([]);
  });

  it('names the effort ramp: base, build, peak, then deload', () => {
    expect(planPhases(4, fourWeeks).map((p) => p.phase)).toEqual(['base', 'build', 'peak', 'deload']);
    expect(planPhases(1, upperLower(1)).map((p) => p.phase)).toEqual(['build']);
    // No deload: one block across the plan.
    expect(planPhases(4, [...upperLower(1), ...upperLower(2), ...upperLower(3), ...upperLower(4)]).map((p) => p.phase)).toEqual([
      'base',
      'build',
      'build',
      'peak',
    ]);
  });

  it('folds consecutive weeks of a phase', () => {
    expect(phaseSpans(planPhases(8, [...fourWeeks, ...fourWeeks.map((s) => ({ ...s, week: s.week + 4 }))]))).toEqual([
      { phase: 'base', from: 1, to: 1 },
      { phase: 'build', from: 2, to: 2 },
      { phase: 'peak', from: 3, to: 3 },
      { phase: 'deload', from: 4, to: 4 },
      { phase: 'base', from: 5, to: 5 },
      { phase: 'build', from: 6, to: 6 },
      { phase: 'peak', from: 7, to: 7 },
      { phase: 'deload', from: 8, to: 8 },
    ]);
  });
});

describe('planOverview', () => {
  const base = {
    weeks: 4,
    startedAt: MON,
    slots: fourWeeks,
    experience: 'intermediate' as const,
  };

  it('opens on this week: a missed session moves to today, the rest shift behind it', () => {
    // Week 2: Mon done (as Lower, a swap), Wed missed, it's Friday morning.
    const o = planOverview({
      ...base,
      workouts: [{ startedAt: at(0), name: 'Upper' }, { startedAt: at(2), name: 'Lower' }, { startedAt: at(7), name: 'Lower' }],
      now: at(11, 9),
    });
    expect(o.week).toBe(2);
    expect(o.phase).toBe('build');
    // Wednesday's Lower runs today; Friday's Upper slides to Saturday.
    expect(o.today).toMatchObject({ status: 'session', planned: 'Lower', did: null, movedFrom: addDays(MON, 9) });
    expect(o.thisWeek.map((d) => [d.status, d.planned, d.did, d.date])).toEqual([
      ['done', 'Upper', 'Lower', addDays(MON, 7)],
      ['today', 'Lower', null, addDays(MON, 11)],
      ['upcoming', 'Upper', null, addDays(MON, 12)],
    ]);
    expect(o.adherence).toEqual({ weekDone: 1, weekDue: 2, weekScheduled: 3, done: 3, due: 5, scheduled: 12 });
    expect(o.next).toMatchObject({ date: addDays(MON, 12), planned: 'Upper', movedFrom: addDays(MON, 11) });
    expect(o.endsOn).toBe(addDays(MON, 27));
  });

  it('marks a rest day and a day already trained', () => {
    const rest = planOverview({ ...base, workouts: [{ startedAt: at(0), name: 'Upper' }], now: at(1, 9) });
    expect(rest.today.status).toBe('rest');
    expect(rest.next?.planned).toBe('Lower');
    // Nothing done Monday: on Tuesday, Monday's session is today's.
    expect(planOverview({ ...base, workouts: [], now: at(1, 9) }).today).toMatchObject({ status: 'session', planned: 'Upper' });
    const done = planOverview({ ...base, workouts: [{ startedAt: at(0, 7), name: 'Upper' }], now: at(0, 20) });
    expect(done.today).toMatchObject({ status: 'done', did: 'Upper' });
  });

  it('compares the week to the target band by experience', () => {
    const o = planOverview({
      ...base,
      workouts: [],
      now: at(1),
      doneSets: { chest: 3, back: 4.5 },
      plannedSets: { chest: 12, back: 8, quads: 22 },
    });
    const by = Object.fromEntries((o.muscles ?? []).map((m) => [m.muscle, m]));
    expect(by.chest).toMatchObject({ done: 3, planned: 12, band: [10, 16], status: 'in' });
    expect(by.back).toMatchObject({ done: 4.5, planned: 8, status: 'below' });
    expect(by.quads).toMatchObject({ done: 0, planned: 22, status: 'above' });
    expect(planOverview({ ...base, workouts: [], now: at(1), doneSets: { chest: 3 }, experience: 'beginner' }).muscles?.[0]?.band).toEqual([6, 10]);
    expect(planOverview({ ...base, workouts: [], now: at(1) }).muscles).toBeNull();
  });

  it('knows a deload week and a finished plan', () => {
    const keepDates = { v: 1, skips: [], postpones: [], keepDates: true };
    expect(planOverview({ ...base, workouts: [], now: at(22), adjust: keepDates }).deloadWeek).toBe(true);
    // Without keep dates, weeks with nothing done pause the plan: still week 1.
    expect(planOverview({ ...base, workouts: [], now: at(22) }).week).toBe(1);
    const done = planOverview({ ...base, workouts: [], now: at(30), adjust: keepDates });
    expect(done.finished).toBe(true);
    expect(done.today.status).toBe('rest');
  });

  it('shapes the same overview for MCP and Ask', () => {
    const o = planOverview({ ...base, workouts: [{ startedAt: at(0), name: 'Upper' }], now: at(2, 9), doneSets: { chest: 3 }, plannedSets: { chest: 12 } });
    const shaped = shapePlanOverview(o);
    expect(shaped.headline).toBe('Base, week 1 of 4: 1 of 3 sessions this week.');
    expect(shaped.phases).toEqual(['Week 1: Base', 'Week 2: Build', 'Week 3: Peak', 'Week 4: Deload']);
    expect(shaped.muscle_sets?.[0]).toEqual({ muscle: 'chest', done: 3, planned: 12, target: '10-16', status: 'in' });
    const list = shapeProgramList(
      [{ id: 'p1', name: 'UL', description: null, weeks: 4, activeSinceDay: 1, slots: [], overview: o }],
      1,
    );
    expect(list.programs[0]?.plan?.week).toBe(1);
    const schema = OUTPUT_SCHEMAS.list_programs as { properties: { programs: { items: { properties: Record<string, unknown> } } } };
    expect(Object.keys(schema.properties.programs.items.properties)).toContain('plan');
  });
});

describe('helpers', () => {
  it('counts fractional sets and the plan-week window', () => {
    expect(fractionalSets([{ sets: 3, primary: 'chest', secondary: ['triceps', 'shoulders'] }, { sets: 2, primary: 'triceps', secondary: [] }])).toEqual({
      chest: 3,
      triceps: 3.5,
      shoulders: 1.5,
    });
    expect(planWeekWindow({ weekStart: addDays(MON, 7), week: 2 })).toEqual({ from: addDays(MON, 7), to: addDays(MON, 14), week: 2 });
    expect(bandStatus(10, [10, 16])).toBe('in');
  });
});
