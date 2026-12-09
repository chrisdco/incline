/**
 * "Next workout" widget snapshot (4x2).
 *
 * One job: what should I train next? Precedence mirrors the Home hero —
 * an in-progress session wins, then today's program slot, then the suggested
 * template, then an empty ready state.
 */
import { formatDelta, WIDGET_LINKS } from './build-extra';
import { formatElapsed, formatUpdatedAt, plural, themeOf, type WidgetTheme } from './types';

export interface NextUpProps extends WidgetTheme {
  eyebrow: string;
  title: string;
  detail: string;
  /** "8-week streak"; the layout adds it to the footer when there is room. */
  streakLabel: string | null;
  /** "1 of 4 sessions · Updated 10:48". */
  footer: string;
  /** Right-hand stat column: this week's volume vs last week. */
  volume: string;
  /** "▲ 2.1k kg" / "▼ 302 kg" vs last week to date; null without last-week data. */
  volumeDelta: string | null;
  volumeUp: boolean;
  /** Deep link the card opens: the running session, else Home. */
  url: string;
}

export interface NextUpInput extends WidgetTheme {
  activeSession: { id?: number; name: string; startedAt: number } | null;
  today: {
    templateName: string;
    week: number;
    estimatedMinutes: number | null;
  } | null;
  suggested: { name: string } | null;
  sessionsThisWeek: number;
  weeklyGoal: number;
  streak: number;
  now: number;
  /** Working volume in kg. */
  volumeThisWeek: number;
  /** Last week up to the same weekday and time (fair mid-week, like Month). */
  volumeLastWeek: number;
  formatVolume: (kg: number) => string;
}

export function buildNextUpProps(input: NextUpInput): NextUpProps {
  const { activeSession, today, suggested, sessionsThisWeek, weeklyGoal, streak, now } = input;

  let eyebrow = 'Ready';
  let title = 'Start a workout';
  let detail = 'No active program yet';

  if (activeSession) {
    eyebrow = 'In progress';
    title = activeSession.name;
    const elapsed = formatElapsed(activeSession.startedAt, now);
    detail = elapsed === 'just now' ? 'Started just now' : `Started ${elapsed} ago`;
  } else if (today) {
    eyebrow = 'Today';
    title = today.templateName;
    detail = `Week ${today.week}${today.estimatedMinutes ? ` · ${today.estimatedMinutes} min` : ''}`;
  } else if (suggested) {
    eyebrow = 'Suggested';
    title = suggested.name;
    detail = 'Based on your recent training';
  }

  const progress =
    weeklyGoal > 0
      ? `${sessionsThisWeek} of ${weeklyGoal} sessions`
      : `${sessionsThisWeek} ${plural(sessionsThisWeek, 'session')} this week`;

  return {
    eyebrow,
    title,
    detail,
    streakLabel: streak >= 2 ? `${streak}-week streak` : null,
    footer: `${progress} · ${formatUpdatedAt(now, now)}`,
    volume: input.formatVolume(input.volumeThisWeek),
    volumeDelta: formatDelta(input.volumeThisWeek, input.volumeLastWeek, input.formatVolume) || null,
    volumeUp: input.volumeThisWeek >= input.volumeLastWeek,
    url: activeSession?.id != null ? WIDGET_LINKS.session(activeSession.id) : WIDGET_LINKS.home,
    ...themeOf(input),
  };
}
