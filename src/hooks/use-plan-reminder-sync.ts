import { useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import { getActivePlanProgress, getActiveProgramState, getProgram } from '@/db/queries/programs';
import { useActivePlanOverview } from '@/hooks/use-data';
import { syncPlanReminders } from '@/lib/notifications/plan-reminders';
import { runExclusive } from '@/lib/run-exclusive';
import { useSettings } from '@/store/settings-store';

/** True when plan reminders own the day (on, and an unfinished plan is active). */
export function usePlanRemindersActive(): boolean {
  const enabled = useSettings((s) => s.planRemindersEnabled);
  const { data: plan } = useActivePlanOverview();
  return enabled && !!plan && !plan.finished;
}

/**
 * Keep the plan's local reminders (contracts/plans/plan-nudges) scheduled for
 * the week ahead. Re-runs on open, toggle, reminder time and plan changes.
 */
export function usePlanReminderSync() {
  const enabled = useSettings((s) => s.planRemindersEnabled);
  const hour = useSettings((s) => s.workoutReminderHour);
  const minute = useSettings((s) => s.workoutReminderMinute);
  const { data: plan } = useActivePlanOverview();
  const planKey = plan
    ? `${plan.programId}:${plan.startedAt}:${plan.totalWeeks}:${plan.finished}:${plan.thisWeek.map((d) => `${d.key}=${d.date ?? ''}${d.status}`).join(',')}:${plan.endsOn}`
    : 'none';
  const syncing = useRef(false);

  useEffect(() => {
    let cancelled = false;
    const run = () =>
      runExclusive(syncing, async () => {
        if (cancelled) return;
        if (!enabled) {
          await syncPlanReminders(null);
          return;
        }
        const active = await getActiveProgramState();
        const [program, progress] = active ? await Promise.all([getProgram(active.programId), getActivePlanProgress()]) : [null, null];
        // A newer run took over: leave the reminders to it.
        if (cancelled) return;
        if (!active || !program) {
          await syncPlanReminders(null);
          return;
        }
        await syncPlanReminders({
          programId: program.id,
          planName: program.name,
          weeks: program.weeks,
          startDay: active.startedAt,
          slots: (program.workouts ?? []).map((w) => ({ week: w.week, day: w.day, name: w.templateName ?? null })),
          hour,
          minute,
          now: Date.now(),
          // The shifted calendar: moves, skips, pauses and the chosen start day.
          days: progress?.days.map((d) => ({ date: d.date, week: d.week, status: d.status, planned: d.planned, movedFrom: d.movedFrom })),
        });
      });
    void run();
    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'active') void run();
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [enabled, hour, minute, planKey]);
}
