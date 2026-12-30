/**
 * Push fresh snapshots to the Android home-screen widgets.
 *
 * Widgets cannot poll and cannot run app code (the runtime is isolated), so
 * values are written when the data they render changes — app start/foreground,
 * table-change events from SQLite, and settings changes (see
 * `useWidgetRefresh`), never on a timer.
 *
 * Every read and every widget stands alone: one that fails is reported and
 * skipped, and the others still update.
 */
import { isRunningInExpoGo } from 'expo';

import { planPhases } from '@/contracts/plans/plan-overview';
import { formatVolume } from '@/db/calc';
import { getTodayProgramSlot, type TodayProgramSlot } from '@/db/queries/programs';
import {
  getWeeklyConsistency,
  getWidgetExtraStats,
  getWidgetWeekStats,
} from '@/db/queries/progress';
import { getActiveWorkout } from '@/db/queries/sessions';
import { getSuggestedTemplate } from '@/db/queries/templates';
import { stepPrefs } from '@/contracts/coaching/load-step';
import { getWidgetDoneToday, getWidgetRoutine, hasFinishedWorkout, type WidgetRoutine } from '@/db/queries/widget-today';
import type { Unit } from '@/db/types';
import { resolveWeightUnit } from '@/lib/units';
import { useSettings } from '@/store/settings-store';

import {
  buildMonthProps,
  buildRoutinesProps,
  buildStreakProps,
  buildVolumeChartProps,
} from './build-extra';
import { buildThisWeekProps } from './build-this-week';
import { buildTodayProps, dayLabel } from './build-today';
import { widgetTheme } from './palette';

let inFlight = false;
let rerun = false;

const DAY_MS = 86_400_000;

/** Run one piece; a failure costs that piece only. Never reaches the app. */
async function attempt<T>(what: string, run: () => T | Promise<T>): Promise<T | null> {
  try {
    return await run();
  } catch (error) {
    if (__DEV__) console.warn(`[widgets] ${what} failed`, error);
    return null;
  }
}

/** Mon..Sun of this week: a plan session still to do. Null without a running plan. */
function plannedDays(slot: TodayProgramSlot | null, now: number): boolean[] | null {
  if (!slot || slot.finished) return null;
  const d = new Date(now);
  const mondayOffset = (d.getDay() + 6) % 7;
  // UTC of the local dates, so a clock change never shifts a day.
  const monday = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate() - mondayOffset);
  const out = Array.from({ length: 7 }, () => false);
  for (const u of slot.upcoming) {
    const at = new Date(u.at);
    const i = Math.round((Date.UTC(at.getFullYear(), at.getMonth(), at.getDate()) - monday) / DAY_MS);
    if (i >= 0 && i < 7) out[i] = true;
  }
  return out;
}

export async function refreshWidgets(now = Date.now()): Promise<void> {
  if (isRunningInExpoGo()) return;
  // A call landing mid-refresh re-runs once afterwards instead of being
  // dropped, so the snapshot always ends on the latest committed state.
  if (inFlight) {
    rerun = true;
    return;
  }
  inFlight = true;
  try {
    const settings = useSettings.getState();
    const { unit, exerciseWeightUnits, widgetHideWeights: hideWeights } = settings;
    const palettes = widgetTheme(settings.accentTheme);
    const fmtVolume = (kg: number) => formatVolume(kg, unit);

    // Today: a failed read must not post a wrong state (a rest day that is
    // not one), so this widget keeps its last snapshot if any of them fails.
    const todayInput = attempt('today', async () => {
      const [active, slot, done, hasHistory] = await Promise.all([
        getActiveWorkout(),
        getTodayProgramSlot(now),
        getWidgetDoneToday(now),
        hasFinishedWorkout(),
      ]);
      const [first, second] = slot?.upcoming ?? [];
      const dueToday = !!first && slot?.sessionKey != null;
      const next = dueToday ? second : first;
      const routine = async (id: number | null, name: string): Promise<WidgetRoutine> =>
        (id != null ? await getWidgetRoutine(id, unit, exerciseWeightUnits, now, stepPrefs(settings)) : null) ?? { id: id ?? 0, name, minutes: 0, lifts: [] };
      // Only what the current state shows is read: one routine at most.
      const todayRoutine = !active && dueToday && first.templateId != null ? await routine(first.templateId, first.name) : null;
      const nextRoutine = !active && !todayRoutine && next ? await routine(next.templateId, next.name) : null;
      const idle = !active && !slot && !done && hasHistory;
      const suggestedId = idle ? (await getSuggestedTemplate())?.id ?? null : null;
      const suggested = suggestedId != null ? await getWidgetRoutine(suggestedId, unit, exerciseWeightUnits, now, stepPrefs(settings)) : null;
      return { active, slot, done, hasHistory, next, todayRoutine, nextRoutine, suggested };
    });

    const [today, consistency, week, extra] = await Promise.all([
      todayInput,
      attempt('consistency', () => getWeeklyConsistency(settings.weeklyWorkoutGoal, now)),
      attempt('week', () => getWidgetWeekStats(now)),
      attempt('month', () => getWidgetExtraStats(now)),
    ]);

    // Lazy require: the widget runtime (and @expo/ui/jetpack-compose) must not
    // reach the web/iOS bundles, and keeping it out of the module graph until
    // the first Android refresh also keeps Expo Go imports safe.
    /* eslint-disable @typescript-eslint/no-require-imports */
    if (today) {
      const { active, slot, done, hasHistory, next, todayRoutine, nextRoutine, suggested } = today;
      const units = new Map<number, Unit>();
      for (const s of active?.sets ?? []) units.set(s.exerciseId, resolveWeightUnit(exerciseWeightUnits, s.exerciseRefKey, unit));
      const props = await attempt('today props', () =>
        buildTodayProps({
          now,
          active: active ? { id: active.id, name: active.name, startedAt: active.startedAt, sets: active.sets } : null,
          plan: slot
            ? {
                programId: slot.program.id,
                name: slot.program.name,
                week: slot.week,
                weeks: slot.program.weeks,
                startsOn: slot.startsOn,
                finished: slot.finished,
              }
            : null,
          today: todayRoutine,
          done: done ? { ...done, lifts: done.lifts.map((l) => ({ ...l, unit: resolveWeightUnit(exerciseWeightUnits, l.refKey, unit) })) } : null,
          next: next && nextRoutine ? { at: next.at, routine: nextRoutine } : null,
          suggested,
          hasHistory,
          hideWeights,
          unitFor: (id) => units.get(id) ?? unit,
          // Only the plain eyes can be drawn from boxes; other looks show nothing.
          showTilt: settings.mascot === 'eyes',
          formatTime: (ms) => new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }),
          ...palettes,
        }),
      );
      if (props) {
        await attempt('NextUp', () => (require('@/widgets/next-up') as typeof import('@/widgets/next-up')).default.updateSnapshot(props));
        await attempt('QuickStart', () => (require('@/widgets/quick-start') as typeof import('@/widgets/quick-start')).default.updateSnapshot(props));
      }
    }

    const slot = today?.slot ?? null;
    if (consistency && week) {
      await attempt('ThisWeek', () =>
        (require('@/widgets/this-week') as typeof import('@/widgets/this-week')).default.updateSnapshot(
          buildThisWeekProps({
            sessionsThisWeek: consistency.sessionsThisWeek,
            weeklyGoal: consistency.goal,
            goalMet: consistency.goalMet,
            trainedDays: week.trainedDays,
            plannedDays: plannedDays(slot, now),
            todayIndex: week.todayIndex,
            streak: settings.showStreaks ? consistency.currentWeeklyStreak : null,
            plan:
              slot && !slot.finished && slot.startsOn == null
                ? {
                    name: slot.program.name,
                    week: slot.week,
                    phases: planPhases(
                      slot.program.weeks,
                      (slot.program.workouts ?? []).map((w) => ({ week: w.week, name: w.templateName ?? null })),
                    ).map((p) => p.phase),
                  }
                : null,
            ...palettes,
          }),
        ),
      );
    }
    if (consistency) {
      await attempt('Streak', () =>
        (require('@/widgets/streak') as typeof import('@/widgets/streak')).default.updateSnapshot(
          buildStreakProps({
            streak: consistency.currentWeeklyStreak,
            best: consistency.bestWeeklyStreak,
            trainedThisWeek: consistency.sessionsThisWeek > 0,
            ...palettes,
          }),
        ),
      );
    }
    if (week) {
      await attempt('VolumeChart', () =>
        (require('@/widgets/volume-chart') as typeof import('@/widgets/volume-chart')).default.updateSnapshot(
          buildVolumeChartProps({
            dailyVolume: week.dailyVolume,
            todayIndex: week.todayIndex,
            lastWeekToDate: week.volumeLastWeek,
            hideWeights,
            formatVolume: fmtVolume,
            ...palettes,
          }),
        ),
      );
    }
    if (extra) {
      await attempt('Month', () =>
        (require('@/widgets/month') as typeof import('@/widgets/month')).default.updateSnapshot(
          buildMonthProps({ ...extra.month, now, hideWeights, formatVolume: fmtVolume, ...palettes }),
        ),
      );
      await attempt('Routines', () =>
        (require('@/widgets/routines') as typeof import('@/widgets/routines')).default.updateSnapshot(
          buildRoutinesProps({ routines: extra.routines, upcoming: slot?.upcoming ?? [], now, dayLabel, ...palettes }),
        ),
      );
    }
    /* eslint-enable @typescript-eslint/no-require-imports */
  } catch {
    // Widgets are a bonus surface — a failure here must never reach the app.
  } finally {
    inFlight = false;
    if (rerun) {
      rerun = false;
      void refreshWidgets();
    }
  }
}
