/**
 * Week widget snapshot (2x2; 4x2 adds the plan).
 *
 * One headline number, then a Mon–Sun strip: tick = trained, ring = planned
 * (without a plan, the ring is today). The streak is one quiet line, so it no
 * longer needs a widget of its own (docs/design/WIDGETS.md).
 */
import { PHASE_COPY, type PlanPhase } from '@/contracts/plans/plan-overview';

import { plural, themeOf, type WidgetTheme } from './types';

/** Bump when props change shape: the layout ignores snapshots of another version. */
export const WEEK_PROPS_VERSION = 2;

export interface WidgetDay {
  letter: string;
  trained: boolean;
  /** Still to do on that day. */
  planned: boolean;
  isToday: boolean;
}

export interface WeekPlanPanel {
  name: string;
  week: string;
  /** "of 8 weeks". */
  weekLabel: string;
  /** One bar per plan week; height 0..1 by phase. */
  bars: { height: number; state: 'done' | 'now' | 'next' }[];
  /** "Build phase, deload next". */
  caption: string;
  /** "Build phase", for a narrow column. */
  captionShort: string;
}

export interface ThisWeekProps extends WidgetTheme {
  v: number;
  eyebrow: string;
  count: string;
  /** "sessions" / "of 4 sessions" — Home's word for the weekly goal. */
  countLabel: string;
  days: WidgetDay[];
  footer: string;
  /** The streak alone, for a narrow column. */
  footerShort: string;
  plan: WeekPlanPanel | null;
}

export interface ThisWeekInput extends WidgetTheme {
  sessionsThisWeek: number;
  weeklyGoal: number;
  goalMet: boolean;
  trainedDays: boolean[];
  /** Mon..Sun: a plan session still to do; null without a running plan. */
  plannedDays: boolean[] | null;
  todayIndex: number;
  /** Null = this person hides streaks. */
  streak: number | null;
  plan: { name: string; week: number; phases: PlanPhase[] } | null;
}

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
/** How hard each phase is meant to be, as a bar height. */
const PHASE_HEIGHT: Record<PlanPhase, number> = { base: 0.45, build: 0.7, peak: 1, deload: 0.3 };

/** The streak in one line, saying what keeps it going when this week is still empty. */
export function streakLine(streak: number, trainedThisWeek: boolean): string {
  if (streak <= 0) return 'First one starts a streak';
  if (!trainedThisWeek) return `Keep your ${streak}-week streak`;
  return `${streak}-week streak`;
}

function planPanel(plan: NonNullable<ThisWeekInput['plan']>): WeekPlanPanel {
  const total = plan.phases.length;
  const now = plan.phases[plan.week - 1];
  const next = plan.phases[plan.week];
  const label = now ? (now === 'deload' ? 'Deload week' : `${PHASE_COPY[now].label} phase`) : '';
  return {
    name: plan.name,
    week: String(plan.week),
    weekLabel: `of ${total} ${plural(total, 'week')}`,
    bars: plan.phases.map((p, i) => ({
      height: PHASE_HEIGHT[p],
      state: i + 1 < plan.week ? 'done' : i + 1 === plan.week ? 'now' : 'next',
    })),
    caption: label && next && next !== now ? `${label}, ${PHASE_COPY[next].label.toLowerCase()} next` : label,
    captionShort: label,
  };
}

export function buildThisWeekProps(input: ThisWeekInput): ThisWeekProps {
  const { sessionsThisWeek, weeklyGoal, goalMet, streak } = input;
  const goal = Math.max(0, weeklyGoal);
  const noun = plural(goal > 0 ? goal : sessionsThisWeek, 'session');
  const left = Math.max(0, goal - sessionsThisWeek);
  const toGo = goal > 0 ? `${left} to go` : '';
  const line = streak === null ? toGo : streakLine(streak, sessionsThisWeek > 0);

  return {
    v: WEEK_PROPS_VERSION,
    eyebrow: 'This week',
    count: String(sessionsThisWeek),
    countLabel: goal > 0 ? `of ${goal} ${noun}` : noun,
    days: LETTERS.map((letter, i) => ({
      letter,
      trained: input.trainedDays[i] ?? false,
      planned: input.plannedDays ? (input.plannedDays[i] ?? false) : i === input.todayIndex,
      isToday: i === input.todayIndex,
    })),
    footer: goalMet ? (streak !== null && streak >= 2 ? `Goal met, ${line}` : 'Goal met') : line,
    footerShort: streak === null ? (goalMet ? 'Goal met' : toGo) : streak > 0 ? `${streak}-week streak` : 'No streak yet',
    plan: input.plan && input.plan.phases.length > 0 ? planPanel(input.plan) : null,
    ...themeOf(input),
  };
}
