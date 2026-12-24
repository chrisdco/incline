import { useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import { getMonthlyRecap, monthlyRecapNotificationBody } from '@/db/queries';
import { recappedMonth, syncMonthlyRecapSchedule } from '@/lib/notifications/recap';
import { runExclusive } from '@/lib/run-exclusive';
import { useSettings } from '@/store/settings-store';

/**
 * Keep the 1st-of-month recap schedule aligned with Settings + fresh copy
 * from the month it closes. Time follows the Sunday digest setting so the
 * digest card needs no extra time picker.
 */
export function useMonthlyRecapSync() {
  const enabled = useSettings((s) => s.monthlyRecapEnabled);
  const hour = useSettings((s) => s.weeklyDigestHour);
  const minute = useSettings((s) => s.weeklyDigestMinute);
  const unit = useSettings((s) => s.unit);
  const syncing = useRef(false);

  useEffect(() => {
    let cancelled = false;

    const run = () =>
      runExclusive(syncing, async () => {
        if (cancelled) return;
        let body = '';
        if (enabled) {
          try {
            const recap = await getMonthlyRecap(recappedMonth(new Date(), hour, minute), unit);
            body = monthlyRecapNotificationBody(recap, unit);
          } catch {
            // The recap falls back to its generic line.
          }
        }
        if (cancelled) return;
        await syncMonthlyRecapSchedule({ enabled, hour, minute, body });
      });

    void run();

    const onAppState = (state: AppStateStatus) => {
      // Leaving too: the workout just logged belongs in the recap.
      if (state === 'active' || state === 'background') void run();
    };
    const sub = AppState.addEventListener('change', onAppState);
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [enabled, hour, minute, unit]);
}
