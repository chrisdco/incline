import { Platform } from 'react-native';

import { cancelNotification, prepareNotifications } from '@/lib/notifications/core';
import {
  NOTIFICATION_CHANNELS,
  NOTIFICATION_IDS,
  type NotificationPayload,
} from '@/lib/notifications/types';

export type WeeklyDigestPrefs = {
  enabled: boolean;
  hour: number;
  minute: number;
  /** This week's recap line; used only for a digest that fires this week. */
  body: string;
};

const GENERIC_BODY = 'Open Incline for your weekly training report.';
/** Sundays scheduled ahead; every app open starts the count again. */
const WEEKS_AHEAD = 8;

const digestId = (i: number) =>
  i === 0 ? NOTIFICATION_IDS.weeklyDigest : `${NOTIFICATION_IDS.weeklyDigest}-${i}`;

export async function cancelWeeklyDigest(): Promise<void> {
  await Promise.all(Array.from({ length: WEEKS_AHEAD }, (_, i) => cancelNotification(digestId(i))));
}

/**
 * Idempotent Sunday digests. Cancel, then reschedule.
 * One dated notification per Sunday, not a weekly repeat: a repeat would say
 * this week's numbers again every week the app stays closed.
 */
export async function syncWeeklyDigestSchedule(prefs: WeeklyDigestPrefs): Promise<boolean> {
  await cancelWeeklyDigest();
  if (!prefs.enabled) return true;

  const mod = await prepareNotifications(NOTIFICATION_CHANNELS.digests);
  if (!mod) return false;

  const hour = Math.min(23, Math.max(0, Math.round(prefs.hour)));
  const minute = Math.min(59, Math.max(0, Math.round(prefs.minute)));
  const data: NotificationPayload = { type: 'weekly_digest' };

  const now = new Date();
  const daysToSunday = (7 - now.getDay()) % 7;
  const sundayAt = (weeks: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysToSunday + weeks * 7, hour, minute).getTime();
  const firedToday = sundayAt(0) <= now.getTime();

  try {
    await Promise.all(
      Array.from({ length: WEEKS_AHEAD }, (_, i) =>
        mod.scheduleNotificationAsync({
          identifier: digestId(i),
          content: {
            title: 'Your week on Incline',
            body: i === 0 && !firedToday && prefs.body ? prefs.body : GENERIC_BODY,
            sound: 'default',
            data,
          },
          trigger: {
            type: mod.SchedulableTriggerInputTypes.DATE,
            date: sundayAt(firedToday ? i + 1 : i),
            ...(Platform.OS === 'android' ? { channelId: NOTIFICATION_CHANNELS.digests } : {}),
          },
        }),
      ),
    );
    return true;
  } catch {
    return false;
  }
}
