import { globSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { showsFeature, type FeatureKey } from '@/contracts/access/features';
import { WIDGET_LINKS } from '@/lib/widgets/build-extra';
import { buildThisWeekProps } from '@/lib/widgets/build-this-week';
import { bestGain, buildTodayProps, dayLabel, formatLoad, groupSets, type TodayInput, type TodayRoutine } from '@/lib/widgets/build-today';
import { PLACEHOLDER_THEME } from '@/lib/widgets/placeholder';
import { formatElapsed, formatUpdatedAt } from '@/lib/widgets/types';

const palettes = PLACEHOLDER_THEME;

const NOW = new Date(2026, 9, 22, 18, 40).getTime(); // Thu 22 Oct 2026, local
const FRI = new Date(2026, 9, 23).getTime();

const lift = (name: string, sets: number, weightKg: number, reps = 8) => ({ name, sets, weightKg, reps, unit: 'metric' as const });
const PUSH: TodayRoutine = { id: 5, name: 'Push A', minutes: 55, lifts: [lift('Bench press', 4, 80), lift('Dips', 3, 0, 10)] };
const PULL: TodayRoutine = { id: 6, name: 'Pull A', minutes: 50, lifts: [lift('Row', 4, 60)] };
const PLAN = { programId: 2, name: 'Strength base', week: 3, weeks: 8, startsOn: null, finished: false };

function today(overrides: Partial<TodayInput> = {}) {
  return buildTodayProps({
    now: NOW,
    active: null,
    plan: null,
    today: null,
    done: null,
    next: null,
    suggested: null,
    hasHistory: true,
    hideWeights: false,
    unitFor: () => 'metric',
    showTilt: true,
    formatTime: () => '18:02',
    ...palettes,
    ...overrides,
  });
}

const set = (exerciseId: number, exerciseName: string, completed: boolean, weight = 45, setType = 'working') => ({
  exerciseId,
  exerciseName,
  completed,
  weight,
  reps: 8,
  setType,
});

describe('buildTodayProps', () => {
  it("shows today's session with its size, first target and a Start that starts it", () => {
    const p = today({ plan: PLAN, today: PUSH });
    expect([p.eyebrow, p.title, p.detail]).toEqual(['Today, week 3 of 8', 'Push A', '2 lifts, 55 min']);
    expect([p.footLabel, p.footValue]).toEqual(['First: Bench press', '80 kg × 8']);
    expect([p.action, p.actionUrl]).toEqual(['Start', 'incline:///start?routine=5']);
    expect(p.url).toBe('incline:///workout/5');
    expect(p.lifts.map((l) => [l.sets, l.done, l.load])).toEqual([[4, 0, '80 kg × 8'], [3, 0, '10 reps']]);
  });

  it('puts a running workout first: the next set, what is done, and Resume', () => {
    const p = today({
      plan: PLAN,
      today: PUSH,
      active: {
        id: 9,
        name: 'Push A',
        startedAt: NOW,
        sets: [set(1, 'Bench press', true), set(1, 'Bench press', true), set(2, 'Incline press', false), set(2, 'Incline press', false)],
      },
    });
    expect([p.eyebrow, p.title, p.detail]).toEqual(['Next, set 1 of 2', 'Incline press', '45 kg × 8']);
    expect([p.footLabel, p.footValue]).toEqual(['Push A, started 18:02', '2 of 4 sets']);
    expect([p.action, p.actionUrl, p.current]).toEqual(['Resume', 'incline:///session/9', 1]);
    expect(p.small).toEqual({ eyebrow: 'Incline press', title: '45 kg × 8', caption: '2 of 4 sets' });
  });

  it('names a warm-up, and handles all sets done and an empty workout', () => {
    const running = (sets: ReturnType<typeof set>[]) => today({ active: { id: 9, name: 'Workout', startedAt: NOW, sets } });
    expect(running([set(1, 'Squat', false, 20, 'warmup'), set(1, 'Squat', false)]).eyebrow).toBe('Next, warm-up');
    expect(running([set(1, 'Squat', true)]).title).toBe('All sets done');
    const empty = running([]);
    expect([empty.title, empty.detail, empty.strip]).toEqual(['Workout', 'No lifts yet', false]);
  });

  it('a rest day says so, names the next session, and offers to train anyway', () => {
    const p = today({ plan: PLAN, next: { at: FRI, routine: PULL } });
    expect([p.title, p.nextValue, p.action, p.quiet]).toEqual(['Rest day', 'Pull A, Friday', '', 'Train anyway']);
    expect(p.tilt).toBe('sleep');
    expect(today({ plan: PLAN, showTilt: false }).tilt).toBe('');
  });

  it('done today shows the best like-for-like gain and what is next', () => {
    const done = {
      id: 12,
      name: 'Push A',
      durationSec: 52 * 60,
      lifts: [
        { name: 'Bench press', sets: 4, topKg: 82.5, prevTopKg: 80, reps: 6, unit: 'metric' as const },
        { name: 'Lateral raise', sets: 3, topKg: 10, prevTopKg: 0, reps: 12, unit: 'metric' as const },
      ],
    };
    const p = today({ plan: PLAN, done, next: { at: FRI, routine: PULL } });
    expect([p.eyebrow, p.title, p.detail]).toEqual(['Done today', 'Push A', '7 sets, 52 min']);
    expect([p.footLabel, p.footValue, p.footUp]).toEqual(['Bench press', '+2.5 kg', true]);
    expect([p.action, p.nextValue, p.url]).toEqual(['', 'Pull A, Friday', 'incline:///summary/12']);
    // A second session still due today wins over the finished one.
    expect(today({ plan: PLAN, done, today: PULL }).title).toBe('Pull A');
  });

  it('covers day one, a plan not started, a finished plan and no plan', () => {
    const first = today({ hasHistory: false });
    expect([first.title, first.action, first.quiet]).toEqual(['Your first workout', 'Start', 'Pick a plan']);
    expect(today({ plan: { ...PLAN, startsOn: new Date(2026, 9, 26).getTime() } }).title).toBe('Starts Monday');
    expect(today({ plan: { ...PLAN, finished: true } }).eyebrow).toBe('Plan finished');
    const suggested = today({ suggested: PULL });
    expect([suggested.eyebrow, suggested.actionUrl]).toEqual(['Suggested', 'incline:///start?routine=6']);
    expect(today().title).toBe('Start a workout');
  });

  it('hidden weights leave no weight in any state', () => {
    const done = { id: 1, name: 'Push A', durationSec: 60, lifts: [{ name: 'Bench', sets: 1, topKg: 82.5, prevTopKg: 80, reps: 6, unit: 'metric' as const }] };
    const states = [
      today({ hideWeights: true, plan: PLAN, today: PUSH }),
      today({ hideWeights: true, done, plan: PLAN, next: { at: FRI, routine: PULL } }),
      today({ hideWeights: true, active: { id: 1, name: 'Push', startedAt: NOW, sets: [set(1, 'Bench', false)] } }),
    ];
    for (const { light: _l, dark: _d, ui: _u, ...copy } of states) expect(JSON.stringify(copy)).not.toMatch(/\bkg\b|\blb\b/);
    expect(states[2].detail).toBe('8 reps');
  });

  it('never names a day that goes stale overnight', () => {
    expect(dayLabel(FRI, NOW)).toBe('Friday');
    expect(dayLabel(NOW, NOW)).toBe('today');
    expect(dayLabel(new Date(2026, 9, 29).getTime(), NOW)).toBe('29 Oct');
    expect(dayLabel(new Date(2026, 9, 19).getTime(), NOW)).toBe('19 Oct');
  });

  it('formats loads, groups sets and finds the biggest relative gain', () => {
    expect(formatLoad(60, 8, 'imperial', false)).toMatch(/lb × 8$/);
    expect(formatLoad(0, 1, 'metric', false)).toBe('1 rep');
    expect(formatLoad(0, 0, 'metric', false)).toBe('');
    expect(groupSets([set(1, 'A', true, 20, 'warmup'), set(1, 'A', true), set(1, 'A', false, 50)])).toMatchObject([
      { name: 'A', sets: 2, done: 1, next: { weight: 50 } },
    ]);
    expect(bestGain([{ topKg: 105, prevTopKg: 100 }, { topKg: 22, prevTopKg: 20 }])?.topKg).toBe(22);
    expect(bestGain([{ topKg: 90, prevTopKg: 100 }, { topKg: 20, prevTopKg: 0 }])).toBeNull();
  });
});

describe('widget links', () => {
  /** Screens behind a feature switch, as a pattern of the paths that open them. */
  const gated = globSync('src/app/**/*.tsx').flatMap((file) => {
    const feature = /<FeatureGate feature="([^"]+)"/.exec(readFileSync(file, 'utf8'))?.[1] as FeatureKey | undefined;
    const route = file.replaceAll('\\', '/').replace(/^src\/app/, '').replace(/\/\([^)]+\)/g, '').replace(/(\/index)?\.tsx$/, '');
    return feature ? [{ feature, opens: new RegExp(`^${route.replace(/\[[^\]]+\]/g, '[^/]+')}$`) }] : [];
  });
  const path = (url: string) => url.replace('incline://', '').replace(/\?.*$/, '');

  it('finds the switched screens', () => {
    expect(gated.find((g) => g.opens.test('/plan-builder'))?.feature).toBe('ai.plans');
  });

  it('only open screens a new account has', () => {
    const closed = gated.filter((g) => !showsFeature(null, g.feature));
    for (const [name, link] of Object.entries(WIDGET_LINKS)) {
      const url = typeof link === 'string' ? link : link(1);
      expect(closed.filter((g) => g.opens.test(path(url))).map((g) => g.feature), name).toEqual([]);
    }
    expect(today({ hasHistory: false }).quietUrl).toBe(WIDGET_LINKS.plans);
  });
});

describe('buildThisWeekProps', () => {
  const none = [false, false, false, false, false, false, false];
  function thisWeek(overrides: Partial<Parameters<typeof buildThisWeekProps>[0]> = {}) {
    return buildThisWeekProps({
      sessionsThisWeek: 0,
      weeklyGoal: 4,
      goalMet: false,
      trainedDays: none,
      plannedDays: null,
      todayIndex: 0,
      streak: 0,
      plan: null,
      ...palettes,
      ...overrides,
    });
  }

  it('renders the count against the goal with trained and planned days', () => {
    const props = thisWeek({
      sessionsThisWeek: 2,
      trainedDays: [true, false, true, false, false, false, false],
      plannedDays: [false, false, false, false, true, true, false],
      todayIndex: 3,
      streak: 5,
    });
    expect([props.eyebrow, props.count, props.countLabel]).toEqual(['This week', '2', 'of 4 sessions']);
    expect(props.days.map((d) => d.letter).join('')).toBe('MTWTFSS');
    expect(props.days.map((d) => (d.trained ? 't' : d.planned ? 'p' : '-')).join('')).toBe('t-t-pp-');
    expect(props.days[3].isToday).toBe(true);
    expect(props.footer).toBe('5-week streak');
  });

  it('rings today without a plan', () => {
    expect(thisWeek({ todayIndex: 2 }).days.findIndex((d) => d.planned)).toBe(2);
  });

  it('says what the streak needs, and marks a met goal', () => {
    expect(thisWeek().footer).toBe('First one starts a streak');
    expect(thisWeek({ streak: 5 }).footer).toBe('Keep your 5-week streak');
    expect(thisWeek({ sessionsThisWeek: 5, goalMet: true, streak: 6 }).footer).toBe('Goal met, 6-week streak');
    expect(thisWeek({ sessionsThisWeek: 5, goalMet: true, streak: 1 }).footer).toBe('Goal met');
  });

  it('says how many are left, not a streak, to someone who hides streaks', () => {
    expect(thisWeek({ sessionsThisWeek: 1, streak: null })).toMatchObject({ footer: '3 to go', footerShort: '3 to go' });
    expect(thisWeek({ sessionsThisWeek: 4, goalMet: true, streak: null })).toMatchObject({ footer: 'Goal met', footerShort: 'Goal met' });
    expect(thisWeek({ weeklyGoal: 0, streak: null }).footer).toBe('');
  });

  it('drops the goal without one and pluralises the noun', () => {
    expect(thisWeek({ sessionsThisWeek: 3, weeklyGoal: 0 }).countLabel).toBe('sessions');
    expect(thisWeek({ sessionsThisWeek: 1, weeklyGoal: 0 }).countLabel).toBe('session');
  });

  it('adds the plan: one bar per week and what this phase is', () => {
    const plan = thisWeek({ plan: { name: 'Base', week: 3, phases: ['base', 'build', 'build', 'deload'] } }).plan!;
    expect(plan.bars.map((b) => b.state)).toEqual(['done', 'done', 'now', 'next']);
    expect([plan.week, plan.weekLabel, plan.caption]).toEqual(['3', 'of 4 weeks', 'Build phase, deload next']);
    expect(thisWeek({ plan: { name: 'Base', week: 4, phases: ['base', 'build', 'build', 'deload'] } }).plan!.caption).toBe('Deload week');
  });
});

describe('widget formatting', () => {
  it('formats elapsed time compactly', () => {
    expect(formatElapsed(NOW - 20 * 1000, NOW)).toBe('just now');
    expect(formatElapsed(NOW - 12 * 60 * 1000, NOW)).toBe('12 min');
    expect(formatElapsed(NOW - 65 * 60 * 1000, NOW)).toBe('1h 05m');
  });

  it('keeps the updated stamp truthful as it ages', () => {
    expect(formatUpdatedAt(NOW, NOW)).toBe('Updated 18:40');
    const yesterday = new Date(2026, 9, 21, 7, 5).getTime();
    expect(formatUpdatedAt(yesterday, NOW)).toBe('Updated Wed 07:05');
    const lastYear = new Date(2025, 11, 2, 7, 5).getTime();
    expect(formatUpdatedAt(lastYear, NOW)).toBe('Updated Dec 2');
  });
});
