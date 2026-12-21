/**
 * Runs the real widget layouts at real sizes, in every state, and checks what
 * the Android renderer cannot tell us: it drops children past 10, ignores
 * unsupported modifiers and draws nothing for a NaN size, all in silence.
 *
 * `WIDGET_PREVIEW=<file.html>` also writes the trees as a page, to look at
 * them without a phone (approximate: browser fonts, same boxes and sizes).
 */
import { writeFileSync } from 'node:fs';
import { createElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

type Mod = { m: string; a: (number | string)[] };
type Layout = (props: never, env: { colorScheme: 'light' | 'dark'; width: number; height: number }) => ReactElement;

vi.mock('@expo/ui/jetpack-compose', () => ({
  Box: 'Box', Button: 'Button', Column: 'Column', Row: 'Row', Spacer: 'Spacer', Text: 'Text',
}));
vi.mock('@expo/ui/jetpack-compose/modifiers', () => {
  const mod = (m: string) => (...a: (number | string)[]) => ({ m, a });
  return Object.fromEntries(
    ['background', 'cornerRadius', 'fillMaxSize', 'fillMaxWidth', 'height', 'padding', 'paddingAll', 'size', 'width'].map((n) => [n, mod(n)]),
  );
});
vi.mock('expo-widgets', () => ({
  createWidget: (name: string, layout: unknown, placeholder: unknown) => ({ name, layout, placeholder }),
}));

import { buildMonthProps, buildRoutinesProps } from '@/lib/widgets/build-extra';
import { buildThisWeekProps } from '@/lib/widgets/build-this-week';
import { buildTodayProps, dayLabel, type TodayInput, type TodayRoutine } from '@/lib/widgets/build-today';
import { widgetTheme } from '@/lib/widgets/palette';
import { DEFAULT_ACCENT } from '@/styles/tokens';

import Month from '../month';
import NextUp from '../next-up';
import QuickStart from '../quick-start';
import Routines from '../routines';
import ThisWeek from '../this-week';

const theme = widgetTheme(DEFAULT_ACCENT);
const NOW = new Date(2026, 11, 16, 18, 40).getTime(); // Wed 16 Dec 2026
const FRI = new Date(2026, 11, 18).getTime();

const lift = (name: string, sets: number, weightKg: number, reps = 8) => ({ name, sets, weightKg, reps, unit: 'metric' as const });
const PUSH: TodayRoutine = {
  id: 5, name: 'Push A', minutes: 55,
  lifts: [lift('Bench press', 4, 80), lift('Incline dumbbell press', 3, 45), lift('Shoulder press', 3, 40), lift('Lateral raise', 3, 10, 12), lift('Triceps pushdown', 3, 0, 12)],
};
const LONG: TodayRoutine = {
  id: 7, name: 'Full body hypertrophy with a long name', minutes: 110,
  lifts: Array.from({ length: 14 }, (_, i) => lift(`Standing single-arm cable movement ${i + 1}`, i === 0 ? 12 : 4, 102.5)),
};
const PULL: TodayRoutine = { ...PUSH, id: 6, name: 'Pull A', minutes: 50 };
const plan = { programId: 2, name: 'Strength base', week: 3, weeks: 8, startsOn: null, finished: false };
const sessionSets = PUSH.lifts.flatMap((l, i) =>
  Array.from({ length: l.sets }, (_, s) => ({ exerciseId: i, exerciseName: l.name, weight: l.weightKg, reps: l.reps, completed: i === 0 || (i === 1 && s < 1) })),
);
const today = (o: Partial<TodayInput>) =>
  buildTodayProps({
    now: NOW, active: null, plan, today: null, done: null, next: null, suggested: null, hasHistory: true, hideWeights: false,
    unitFor: () => 'metric', showTilt: true, formatTime: () => '18:02', ...theme, ...o,
  });
const done = (gain: boolean) => ({
  id: 1, name: 'Push A', durationSec: 3120,
  lifts: PUSH.lifts.map((l) => ({ name: l.name, sets: l.sets, topKg: l.weightKg, prevTopKg: gain && l.weightKg ? l.weightKg - 2.5 : 0, reps: l.reps, unit: l.unit })),
});

const TODAY = {
  ready: today({ today: PUSH }),
  long: today({ today: LONG }),
  mid: today({ active: { id: 1, name: 'Push A', startedAt: NOW, sets: sessionSets } }),
  allDone: today({ active: { id: 1, name: 'Push A', startedAt: NOW, sets: sessionSets.map((s) => ({ ...s, completed: true })) } }),
  empty: today({ active: { id: 1, name: 'Workout', startedAt: NOW, sets: [] } }),
  done: today({ done: done(true), next: { at: FRI, routine: PULL } }),
  doneNoGain: today({ done: done(false), next: { at: FRI, routine: PULL } }),
  rest: today({ next: { at: FRI, routine: PULL } }),
  starts: today({ plan: { ...plan, startsOn: FRI }, next: { at: FRI, routine: PULL } }),
  first: today({ plan: null, hasHistory: false }),
  finished: today({ plan: { ...plan, finished: true } }),
  hidden: today({ today: PUSH, hideWeights: true }),
  nothing: today({ plan: null }),
};
const phases = (n: number) => Array.from({ length: n }, (_, i) => (['base', 'build', 'peak', 'deload'] as const)[i % 4]);
const week = (o: Partial<Parameters<typeof buildThisWeekProps>[0]>) =>
  buildThisWeekProps({
    sessionsThisWeek: 2, weeklyGoal: 4, goalMet: false, trainedDays: [true, false, true, false, false, false, false],
    plannedDays: [false, false, false, false, true, true, false], todayIndex: 2, streak: 5, plan: null, ...theme, ...o,
  });
const WEEK = {
  plain: week({}),
  plan: week({ plan: { name: 'Strength base', week: 3, phases: phases(8) } }),
  planLong: week({ plan: { name: 'A plan with quite a long name', week: 12, phases: phases(52) }, goalMet: true, sessionsThisWeek: 4, streak: 12 }),
  zero: week({ sessionsThisWeek: 0, trainedDays: [], streak: 0 }),
};
const month = (o: Partial<Parameters<typeof buildMonthProps>[0]>) =>
  buildMonthProps({
    monthStart: new Date(2026, 11, 1).getTime(), trainedDates: [1, 3, 5, 7, 9, 11, 14, 16], workouts: 8, durationSec: 25800, volume: 38200,
    now: NOW, hideWeights: false, formatVolume: (v) => `${v.toLocaleString('en-US')} kg`, ...theme, ...o,
  });
const MONTH = {
  usual: month({}),
  // Six week rows: the tightest calendar.
  sixRows: month({ monthStart: new Date(2026, 7, 1).getTime(), now: new Date(2026, 7, 20).getTime() }),
  hidden: month({ hideWeights: true }),
  empty: month({ trainedDates: [], workouts: 0, durationSec: 0, volume: 0 }),
};
const ROUTINES = {
  usual: buildRoutinesProps({
    routines: ['Push A', 'Pull A', 'Legs', 'Upper', 'Arms', 'Core and conditioning day'].map((name, i) => ({ id: 5 + i, name, lastAt: i < 4 ? new Date(2026, 11, 14 - i).getTime() : null })),
    upcoming: [{ at: new Date(2026, 11, 16).getTime(), templateId: 5, name: 'Push A' }, { at: FRI, templateId: 6, name: 'Pull A' }],
    now: NOW, dayLabel, ...theme,
  }),
  empty: buildRoutinesProps({ routines: [], upcoming: [], now: NOW, dayLabel, ...theme }),
};

const CASES: [string, { layout: Layout; placeholder: unknown }, Record<string, unknown>, [number, number][]][] = [
  ['Today', NextUp as never, TODAY, [[374, 204], [374, 312], [276, 220], [250, 110], [320, 150]]],
  ['Small', QuickStart as never, TODAY, [[179, 96], [130, 102], [110, 48], [374, 96]]],
  ['Week', ThisWeek as never, WEEK, [[179, 204], [130, 160], [110, 110], [374, 204], [276, 180]]],
  ['Month', Month as never, MONTH, [[374, 204], [374, 312], [276, 220], [250, 110]]],
  ['Routines', Routines as never, ROUTINES, [[374, 312], [276, 220], [250, 180]]],
];

type Node = { type: string; props: Record<string, unknown>; kids: (Node | string)[] };
function flatten(node: ReactNode): (Node | string)[] {
  if (node === null || node === undefined || typeof node === 'boolean') return [];
  if (typeof node === 'string' || typeof node === 'number') return [String(node)];
  if (Array.isArray(node)) return node.flatMap(flatten);
  const el = node as ReactElement<Record<string, unknown>>;
  if (typeof el.type !== 'string') return flatten(el.props.children as ReactNode);
  return [{ type: el.type, props: el.props, kids: flatten(el.props.children as ReactNode) }];
}
const mods = (n: Node) => (n.props.modifiers ?? []) as Mod[];

function problems(node: Node, at: string): string[] {
  const here = `${at}/${node.type}`;
  const out: string[] = [];
  if (node.type !== 'Text' && node.kids.length > 10) out.push(`${here}: ${node.kids.length} children`);
  for (const { m, a } of mods(node)) {
    if (a.some((v) => (typeof v === 'number' ? !Number.isFinite(v) || v < 0 : !v))) out.push(`${here}: ${m}(${a.join(', ')})`);
  }
  if (node.type === 'Text') {
    if (!node.props.color) out.push(`${here}: no color`);
    if (node.kids.some((k) => typeof k === 'string' && /undefined|NaN|null|\[object/.test(k))) out.push(`${here}: "${node.kids.join('')}"`);
  }
  // Fixed-width children must fit a fixed-width row.
  const own = mods(node).find((x) => x.m === 'width')?.a[0] as number | undefined;
  if (node.type === 'Row' && own !== undefined) {
    const used = node.kids.reduce((n, k) => n + (typeof k === 'string' ? 0 : ((mods(k).find((x) => x.m === 'width' || x.m === 'size')?.a[0] as number) ?? 0)), 0);
    if (used > own + 0.5) out.push(`${here}: children ${used} in ${own}`);
  }
  return [...out, ...node.kids.flatMap((k, i) => (typeof k === 'string' ? [] : problems(k, `${here}[${i}]`)))];
}

const ALIGN: Record<string, string> = { Start: 'flex-start', Center: 'center', End: 'flex-end' };
function html(n: Node | string): string {
  if (typeof n === 'string') return n.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const css: string[] = ['box-sizing:border-box;flex:none'];
  for (const { m, a } of mods(n)) {
    if (m === 'background') css.push(`background:${a[0]}`);
    if (m === 'cornerRadius') css.push(`border-radius:${a[0]}px;overflow:hidden`);
    if (m === 'fillMaxSize') css.push('width:100%;height:100%');
    if (m === 'width' || m === 'height') css.push(`${m}:${a[0]}px`);
    if (m === 'size') css.push(`width:${a[0]}px;height:${a[1]}px`);
    if (m === 'paddingAll') css.push(`padding:${a[0]}px`);
    if (m === 'padding') css.push(`padding:${a[1]}px ${a[2]}px ${a[3]}px ${a[0]}px`);
  }
  if (n.type === 'Button') css.push(`display:grid;background:${(n.props.colors as { containerColor: string }).containerColor}`);
  if (n.type === 'Row') css.push(`display:flex;align-items:${{ center: 'center', bottom: 'flex-end' }[n.props.verticalAlignment as string] ?? 'flex-start'}`);
  if (n.type === 'Column') css.push(`display:flex;flex-direction:column;align-items:${{ center: 'center', end: 'flex-end' }[n.props.horizontalAlignment as string] ?? 'flex-start'}`);
  if (n.type === 'Box') {
    const [, v, x] = /^(top|center|bottom)(Start|Center|End)?$/.exec((n.props.contentAlignment as string) ?? 'topStart')!;
    css.push(`display:grid;align-items:${{ top: 'start', center: 'center', bottom: 'end' }[v]};justify-items:${ALIGN[x ?? 'Center'].replace('flex-', '')};grid-template:minmax(0,1fr)/minmax(0,1fr)`);
  }
  if (n.type === 'Text') {
    const s = n.props.style as { fontSize: number; fontWeight?: string };
    const max = n.props.maxLines as number | undefined;
    css.push(`color:${n.props.color};font-size:${s.fontSize}px;font-weight:${Number(s.fontWeight ?? 400) >= 700 ? 700 : 400};line-height:1.17;flex:0 1 auto;max-width:100%`);
    if (max === 1) css.push('white-space:nowrap;overflow:hidden;text-overflow:ellipsis');
  }
  const layer = n.type === 'Box' ? 'class="b" ' : '';
  return `<div ${layer}style="${css.join(';')}">${n.kids.map(html).join('')}</div>`;
}

describe('widget layouts', () => {
  const page: string[] = [];
  for (const [name, widget, states, sizes] of CASES) {
    it(`${name} draws every state at every size within the renderer's limits`, () => {
      const bad: string[] = [];
      for (const [state, props] of Object.entries({ ...states, old: { ...theme }, placeholder: widget.placeholder })) {
        // Routines kept its shape, so an old snapshot has items and draws as before.
        if (state === 'old' && name === 'Routines') continue;
        for (const [width, height] of sizes) {
          for (const colorScheme of ['light', 'dark'] as const) {
            const [tree] = flatten(createElement('Root', null, widget.layout(props as never, { colorScheme, width, height }))) as Node[];
            bad.push(...problems(tree, `${name} ${state} ${width}x${height}`));
            if (process.env.WIDGET_PREVIEW && (colorScheme === 'light' ? state !== 'old' : state === 'ready' || state === 'plan' || state === 'usual')) {
              page.push(`<figure data-w="${name}"><figcaption>${name} ${state} ${width}x${height}</figcaption><div style="width:${width}px;height:${height}px;display:grid">${tree.kids.map(html).join('')}</div></figure>`);
            }
          }
        }
      }
      expect(bad).toEqual([]);
    });
  }
  it.runIf(!!process.env.WIDGET_PREVIEW)('writes the preview page', () => {
    writeFileSync(
      process.env.WIDGET_PREVIEW!,
      `<!doctype html><meta charset="utf-8"><style>body{margin:16px;background:#9aa7b5;font-family:Roboto,Arial;display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start}figure{margin:0}figcaption{font-size:11px;margin-bottom:4px}.b>*{grid-area:1/1}</style>${page.join('\n')}<script>const q=new URLSearchParams(location.search).get('w');if(q)document.querySelectorAll('figure').forEach(f=>{if(f.dataset.w!==q)f.remove()})</script>`,
    );
  });
});
