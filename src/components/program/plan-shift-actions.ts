import { useToast } from '@/components/ui/toast';
import { localDay, withDismissed, withKeepDates, withLight, withPickUp, withPostpone, withRestore, withSkip, type PlanAdjustments } from '@/contracts/plans/plan-shift';
import { updatePlanAdjustments } from '@/db/queries/programs';
import { useHaptics } from '@/hooks/use-haptics';
import { captureError } from '@/lib/error-sink';
import { track } from '@/lib/telemetry/track';

/**
 * What a person can decide about this week's sessions (PLANS.md §4a). Each is
 * one write with its sync row, and a toast with Undo that puts the previous
 * value back exactly, so nothing changes without a way back.
 */
export function usePlanShiftActions() {
  const { toast } = useToast();
  const { impact } = useHaptics();

  const run = (op: string, change: (a: PlanAdjustments, today: number) => PlanAdjustments, title: string | null) => {
    impact();
    track('plan_adjust', { op });
    void updatePlanAdjustments((a) => change(a, localDay(Date.now())))
      .then((previous) => {
        if (!previous || title === null) return;
        toast({
          title,
          variant: 'success',
          action: { label: 'Undo', onPress: () => void updatePlanAdjustments(() => previous).catch((e: unknown) => captureError(e, { where: 'plan-shift.undo' })) },
        });
      })
      .catch((e: unknown) => {
        captureError(e, { where: 'plan-shift' });
        toast({ title: 'Could not change the plan', variant: 'destructive' });
      });
  };

  return {
    /** Today's session moves to tomorrow; the rest of the week shifts behind it. */
    notToday: (key: string, name: string | null) => run('not_today', (a, t) => withPostpone(a, key, t), `${name ?? 'Session'} moved to tomorrow`),
    skip: (key: string, name: string | null) => run('skip', (a, t) => withSkip(a, key, t), `${name ?? 'Session'} skipped this week`),
    restore: (key: string, name: string | null) => run('restore', (a, t) => withRestore(a, key, t), `${name ?? 'Session'} is back on`),
    pickUp: (awaySince: number) => run('pick_up', (a) => withPickUp(a, localDay(awaySince)), 'Picked up where you left off'),
    /** Run these sessions lighter (plan-adapt): same exercises, half the sets. No title: the control itself shows it and takes it back. */
    light: (keys: readonly string[], on: boolean, title: string | null) => run(on ? 'light_on' : 'light_off', (a) => withLight(a, keys, on), title),
    /** Hide a plan suggestion everywhere (synced); Undo brings it back. */
    dismiss: (id: string) => run('dismiss_suggestion', (a) => withDismissed(a, id), 'Suggestion hidden'),
    keepDates: (on: boolean) => run(on ? 'keep_dates_on' : 'keep_dates_off', (a) => withKeepDates(a, on), on ? 'Dates stay fixed' : 'A missed week pauses the plan'),
  };
}
