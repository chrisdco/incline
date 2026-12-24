import { cancelRecapSeries, scheduleRecapSeries } from '@/lib/notifications/recap-series';
import { NOTIFICATION_IDS } from '@/lib/notifications/types';

export type MonthlyRecapPrefs = {
  enabled: boolean;
  hour: number;
  minute: number;
  /** Recap line of the month `recappedMonth` names. */
  body: string;
};

/** Months from now to the 1st that fires next: 0 only on the 1st, before the hour. */
function monthsToNext(now: Date, hour: number, minute: number): number {
  return new Date(now.getFullYear(), now.getMonth(), 1, hour, minute).getTime() > now.getTime() ? 0 : 1;
}

/** Start of the month the next recap closes: this one, or last month until the 1st's recap has fired. */
export function recappedMonth(now: Date, hour: number, minute: number): number {
  return new Date(now.getFullYear(), now.getMonth() + monthsToNext(now, hour, minute) - 1, 1).getTime();
}

export async function cancelMonthlyRecap(): Promise<void> {
  await cancelRecapSeries(NOTIFICATION_IDS.monthlyRecap);
}

/** Monthly recaps on the 1st, same channel as the Sunday digest. */
export async function syncMonthlyRecapSchedule(prefs: MonthlyRecapPrefs): Promise<boolean> {
  if (!prefs.enabled) {
    await cancelMonthlyRecap();
    return true;
  }
  const now = new Date();
  const first = monthsToNext(now, prefs.hour, prefs.minute);

  return scheduleRecapSeries({
    id: NOTIFICATION_IDS.monthlyRecap,
    title: 'Your month on Incline',
    body: prefs.body,
    genericBody: 'Open Incline for your monthly training report.',
    data: { type: 'monthly_recap' },
    at: (i) => new Date(now.getFullYear(), now.getMonth() + first + i, 1, prefs.hour, prefs.minute).getTime(),
  });
}
