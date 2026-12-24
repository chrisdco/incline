import { cancelRecapSeries, scheduleRecapSeries } from '@/lib/notifications/recap-series';
import { NOTIFICATION_IDS } from '@/lib/notifications/types';

export type WeeklyDigestPrefs = {
  enabled: boolean;
  hour: number;
  minute: number;
  /** This week's recap line; used only for a digest that fires this week. */
  body: string;
};

export async function cancelWeeklyDigest(): Promise<void> {
  await cancelRecapSeries(NOTIFICATION_IDS.weeklyDigest);
}

/** Sunday digests. This Sunday's quotes the week, later ones do not. */
export async function syncWeeklyDigestSchedule(prefs: WeeklyDigestPrefs): Promise<boolean> {
  if (!prefs.enabled) {
    await cancelWeeklyDigest();
    return true;
  }
  const now = new Date();
  const daysToSunday = (7 - now.getDay()) % 7;
  const sundayAt = (weeks: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysToSunday + weeks * 7, prefs.hour, prefs.minute).getTime();
  const firedToday = sundayAt(0) <= now.getTime();

  return scheduleRecapSeries({
    id: NOTIFICATION_IDS.weeklyDigest,
    title: 'Your week on Incline',
    body: firedToday ? null : prefs.body,
    genericBody: 'Open Incline for your weekly training report.',
    data: { type: 'weekly_digest' },
    at: (i) => sundayAt(firedToday ? i + 1 : i),
  });
}
