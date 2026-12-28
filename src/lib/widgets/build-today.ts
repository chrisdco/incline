/**
 * Today widget snapshot: what do I do now? One set of props for the big
 * widget (`NextUp`, 4x2 and up) and the small one (`QuickStart`, 2x1).
 * Design and states: docs/design/WIDGETS.md.
 *
 * Precedence mirrors Home: a running workout, then today's plan session, then
 * what was finished today, a rest day, and only without a plan a suggestion.
 *
 * Strings are '' and never null: nulls inside nested values crash the native
 * Widget constructor (see formatDelta in build-extra.ts).
 */
import { formatWeight } from '@/db/calc';
import type { Unit } from '@/db/types';

import { pickRestTarget, type RestSessionSet } from '../rest-ongoing/build';
import { WIDGET_LINKS } from './build-extra';
import { plural, themeOf, type WidgetTheme } from './types';

/** Bump when props change shape: a layout ignores snapshots of another version. */
export const TODAY_PROPS_VERSION = 2;

export interface TodayLift {
  name: string;
  sets: number;
  done: number;
  /** "80 kg × 8", "8 reps" (bodyweight, or weights hidden), or ''. */
  load: string;
}

export interface TodayProps extends WidgetTheme {
  v: number;
  eyebrow: string;
  title: string;
  detail: string;
  /** The detail is the number to act on (next set's load), so it is set larger. */
  detailStrong: boolean;
  footLabel: string;
  footValue: string;
  /** The foot value is a gain: accent text. */
  footUp: boolean;
  nextLabel: string;
  nextValue: string;
  /** Draw the set strip (one mark per set, grouped by lift). */
  strip: boolean;
  lifts: TodayLift[];
  /** Index of the lift being trained; -1 outside a workout. */
  current: number;
  /** Tall layout: the lifts as a list, with its own heading. */
  listEyebrow: string;
  listTitle: string;
  listFoot: string;
  /** Filled button; '' = none. */
  action: string;
  actionUrl: string;
  /** Second, quiet button; '' = none. */
  quiet: string;
  quietUrl: string;
  /** Tapping anywhere else. */
  url: string;
  /** Tilt, drawn from boxes: '' off, 'sleep' or 'awake'. */
  tilt: string;
  /** 2x1. */
  small: { eyebrow: string; title: string; caption: string };
}

export interface TodayRoutineLift {
  name: string;
  sets: number;
  /** 0 = no weight known (new or bodyweight). */
  weightKg: number;
  reps: number;
  unit: Unit;
}

export interface TodayRoutine {
  id: number;
  name: string;
  /** 0 = unknown. */
  minutes: number;
  lifts: TodayRoutineLift[];
}

export interface TodayInput extends WidgetTheme {
  now: number;
  active: { id: number; name: string; startedAt: number; sets: RestSessionSet[] } | null;
  plan: {
    programId: number;
    name: string;
    week: number;
    weeks: number;
    startsOn: number | null;
    finished: boolean;
  } | null;
  /** Today's plan session, still to do. */
  today: TodayRoutine | null;
  /** The last workout finished today. */
  done: {
    id: number;
    name: string;
    durationSec: number;
    lifts: { name: string; sets: number; topKg: number; prevTopKg: number; reps: number; unit: Unit }[];
  } | null;
  /** The next plan session after today. */
  next: { at: number; routine: TodayRoutine } | null;
  suggested: TodayRoutine | null;
  hasHistory: boolean;
  hideWeights: boolean;
  unitFor: (exerciseId: number) => Unit;
  showTilt: boolean;
  formatTime: (ms: number) => string;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * "Friday" within a week, else "12 Jan". Never "tomorrow": widgets are not
 * redrawn at midnight, so it would be wrong the next morning.
 */
export function dayLabel(at: number, now: number): string {
  const a = new Date(at);
  const n = new Date(now);
  // UTC of the local dates, so a clock change never shifts the count.
  const days = Math.round(
    (Date.UTC(a.getFullYear(), a.getMonth(), a.getDate()) - Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())) / 86_400_000,
  );
  if (days === 0) return 'today';
  if (days > 0 && days < 7) return WEEKDAYS[a.getDay()];
  return `${a.getDate()} ${MONTHS[a.getMonth()]}`;
}

/** "80 kg × 8"; reps only when the weight is unknown or hidden. */
export function formatLoad(weightKg: number, reps: number, unit: Unit, hide: boolean): string {
  if (weightKg > 0 && !hide) return reps > 0 ? `${formatWeight(weightKg, unit)} × ${reps}` : formatWeight(weightKg, unit);
  return reps > 0 ? `${reps} ${plural(reps, 'rep')}` : '';
}

/**
 * The lift whose heaviest working weight went up most since the same workout
 * last time, relative to its weight. Like with like, never a whole week.
 */
export function bestGain<T extends { topKg: number; prevTopKg: number }>(lifts: readonly T[]): T | null {
  let best: T | null = null;
  let bestRatio = 0;
  for (const l of lifts) {
    if (l.prevTopKg <= 0 || l.topKg <= l.prevTopKg) continue;
    const ratio = l.topKg / l.prevTopKg;
    if (ratio > bestRatio) {
      best = l;
      bestRatio = ratio;
    }
  }
  return best;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function size(r: TodayRoutine): string {
  const lifts = r.lifts.length ? `${r.lifts.length} ${plural(r.lifts.length, 'lift')}` : '';
  const time = r.minutes > 0 ? `${r.minutes} min` : '';
  return [lifts, time].filter(Boolean).join(', ');
}

/** Session sets grouped by exercise in order; warm-ups don't count as sets. */
export function groupSets(sets: readonly RestSessionSet[]): { exerciseId: number; name: string; sets: number; done: number; next: RestSessionSet }[] {
  const by = new Map<number, { exerciseId: number; name: string; sets: number; done: number; next: RestSessionSet; open: boolean }>();
  for (const s of sets) {
    if (s.setType === 'warmup') continue;
    const g = by.get(s.exerciseId);
    if (!g) {
      by.set(s.exerciseId, { exerciseId: s.exerciseId, name: s.exerciseName, sets: 1, done: s.completed ? 1 : 0, next: s, open: !s.completed });
      continue;
    }
    g.sets += 1;
    if (s.completed) g.done += 1;
    // The load shown is the next open set's, or the last one's when all are done.
    if (!g.open) g.next = s;
    if (!s.completed) g.open = true;
  }
  return [...by.values()].map(({ open: _open, ...g }) => g);
}

export function buildTodayProps(input: TodayInput): TodayProps {
  const { now, active, plan, today, done, next, suggested, hideWeights } = input;

  const base: TodayProps = {
    v: TODAY_PROPS_VERSION,
    eyebrow: '',
    title: '',
    detail: '',
    detailStrong: false,
    footLabel: '',
    footValue: '',
    footUp: false,
    nextLabel: '',
    nextValue: '',
    strip: false,
    lifts: [],
    current: -1,
    listEyebrow: '',
    listTitle: '',
    listFoot: '',
    action: '',
    actionUrl: '',
    quiet: '',
    quietUrl: '',
    url: WIDGET_LINKS.home,
    tilt: '',
    small: { eyebrow: '', title: '', caption: '' },
    ...themeOf(input),
  };
  const tilt = (mood: 'sleep' | 'awake') => (input.showTilt ? mood : '');
  const toLifts = (r: TodayRoutine): TodayLift[] =>
    r.lifts.map((l) => ({ name: l.name, sets: l.sets, done: 0, load: formatLoad(l.weightKg, l.reps, l.unit, hideWeights) }));
  const planUrl = plan ? WIDGET_LINKS.program(plan.programId) : WIDGET_LINKS.home;
  const planWeek = plan && !plan.finished && plan.startsOn == null ? `week ${plan.week} of ${plan.weeks}` : '';

  if (active) {
    const url = WIDGET_LINKS.session(active.id);
    const groups = groupSets(active.sets);
    const total = groups.reduce((n, g) => n + g.sets, 0);
    const made = groups.reduce((n, g) => n + g.done, 0);
    const count = `${made} of ${total} ${plural(total, 'set')}`;
    const started = `${active.name}, started ${input.formatTime(active.startedAt)}`;
    const target = pickRestTarget(active.sets, input.unitFor);
    const open = active.sets.find((s) => !s.completed);
    const current = open ? groups.findIndex((g) => g.exerciseId === open.exerciseId) : -1;
    const common = {
      ...base,
      strip: total > 0,
      lifts: groups.map((g) => ({
        name: g.name,
        sets: g.sets,
        done: g.done,
        load: formatLoad(g.next.weight, g.next.reps, input.unitFor(g.exerciseId), hideWeights),
      })),
      current,
      url,
      actionUrl: url,
    };
    if (target.next) {
      const t = target.next;
      const load = formatLoad(t.weightKg, t.reps, t.unit, hideWeights);
      const name = target.exerciseName ?? active.name;
      const step = t.warmUp ? 'warm-up' : `set ${t.setNumber} of ${groups[current]?.sets ?? t.setNumber}`;
      return {
        ...common,
        eyebrow: `Next, ${step}`,
        title: name,
        detail: load,
        detailStrong: true,
        footLabel: started,
        footValue: count,
        listEyebrow: started,
        listTitle: count,
        listFoot: `Next: ${name}`,
        action: 'Resume',
        small: { eyebrow: name, title: load || cap(step), caption: total > 0 ? count : cap(step) },
      };
    }
    const title = total > 0 ? 'All sets done' : active.name;
    const detail = total > 0 ? 'Finish, or add more' : 'No lifts yet';
    return {
      ...common,
      eyebrow: 'In progress',
      title,
      detail,
      footLabel: 'Started',
      footValue: input.formatTime(active.startedAt),
      listEyebrow: started,
      listTitle: title,
      listFoot: detail,
      action: 'Resume',
      small: { eyebrow: 'In progress', title, caption: `Started ${input.formatTime(active.startedAt)}` },
    };
  }

  const ready = (r: TodayRoutine, eyebrow: string, smallEyebrow: string): TodayProps => {
    const lifts = toLifts(r);
    const first = lifts.find((l) => l.load) ?? lifts[0];
    return {
      ...base,
      eyebrow,
      title: r.name,
      detail: size(r),
      footLabel: first ? `First: ${first.name}` : '',
      footValue: first?.load ?? '',
      strip: lifts.length > 0,
      lifts,
      listEyebrow: eyebrow,
      listTitle: r.name,
      listFoot: size(r),
      action: 'Start',
      actionUrl: WIDGET_LINKS.startRoutine(r.id),
      url: WIDGET_LINKS.routine(r.id),
      small: { eyebrow: smallEyebrow, title: r.name, caption: r.minutes > 0 ? `${r.minutes} min` : size(r) },
    };
  };

  if (today) return ready(today, planWeek ? `Today, ${planWeek}` : 'Today', 'Today');

  const nextValue = next ? `${next.routine.name}, ${dayLabel(next.at, now)}` : '';

  if (done) {
    const sets = done.lifts.reduce((n, l) => n + l.sets, 0);
    const minutes = Math.round(done.durationSec / 60);
    const summary = [sets > 0 ? `${sets} ${plural(sets, 'set')}` : '', minutes > 0 ? `${minutes} min` : ''].filter(Boolean).join(', ');
    const gain = hideWeights ? null : bestGain(done.lifts);
    return {
      ...base,
      eyebrow: 'Done today',
      title: done.name,
      detail: summary,
      footLabel: gain ? gain.name : '',
      footValue: gain ? `+${formatWeight(gain.topKg - gain.prevTopKg, gain.unit)}` : '',
      footUp: !!gain,
      nextLabel: next ? 'Next' : '',
      nextValue,
      strip: sets > 0,
      lifts: done.lifts.map((l) => ({ name: l.name, sets: l.sets, done: l.sets, load: formatLoad(l.topKg, l.reps, l.unit, hideWeights) })),
      listEyebrow: 'Done today',
      listTitle: done.name,
      listFoot: next ? `Next: ${nextValue}` : summary,
      url: WIDGET_LINKS.summary(done.id),
      tilt: tilt('awake'),
      small: { eyebrow: 'Done today', title: done.name, caption: next ? `Next: ${nextValue}` : summary },
    };
  }

  if (plan && !plan.finished) {
    const title = plan.startsOn != null ? `Starts ${dayLabel(plan.startsOn, now)}` : 'Rest day';
    const eyebrow = plan.startsOn != null ? plan.name : `Today, ${planWeek}`;
    return {
      ...base,
      eyebrow,
      title,
      nextLabel: next ? 'Next' : '',
      nextValue,
      footLabel: next ? ['Next', size(next.routine)].filter(Boolean).join(', ') : '',
      footValue: nextValue,
      detail: '',
      lifts: next ? toLifts(next.routine) : [],
      listEyebrow: eyebrow,
      listTitle: title,
      listFoot: next ? size(next.routine) : '',
      quiet: 'Train anyway',
      quietUrl: WIDGET_LINKS.workouts,
      url: planUrl,
      tilt: tilt('sleep'),
      small: { eyebrow: plan.startsOn != null ? 'Plan' : 'Today', title, caption: next ? `Next: ${nextValue}` : plan.name },
    };
  }

  if (!input.hasHistory) {
    const title = 'Your first workout';
    const detail = 'Log any lift. Your next target shows up here.';
    return {
      ...base,
      eyebrow: 'Incline',
      title,
      detail,
      listEyebrow: 'Incline',
      listTitle: title,
      listFoot: detail,
      action: 'Start',
      actionUrl: WIDGET_LINKS.start,
      quiet: 'Pick a plan',
      quietUrl: WIDGET_LINKS.planBuilder,
      tilt: tilt('awake'),
      small: { eyebrow: 'Incline', title: 'First workout', caption: 'Any lift counts' },
    };
  }

  if (plan?.finished) {
    return {
      ...base,
      eyebrow: 'Plan finished',
      title: plan.name,
      detail: 'See how it went and pick what is next',
      listEyebrow: 'Plan finished',
      listTitle: plan.name,
      listFoot: 'See how it went and pick what is next',
      action: 'Open',
      actionUrl: planUrl,
      url: planUrl,
      small: { eyebrow: 'Plan finished', title: plan.name, caption: 'Pick what is next' },
    };
  }

  if (suggested) return ready(suggested, 'Suggested', 'Suggested');

  return {
    ...base,
    eyebrow: 'Ready',
    title: 'Start a workout',
    listEyebrow: 'Ready',
    listTitle: 'Start a workout',
    action: 'Start',
    actionUrl: WIDGET_LINKS.start,
    small: { eyebrow: 'Ready', title: 'Start', caption: 'Empty workout' },
  };
}
