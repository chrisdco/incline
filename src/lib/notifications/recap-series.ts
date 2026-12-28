import { Platform } from 'react-native';

import { cancelNotification, prepareNotifications } from '@/lib/notifications/core';
import { NOTIFICATION_CHANNELS, type NotificationPayload } from '@/lib/notifications/types';

/** How many are scheduled ahead; every app open starts the count again. */
const AHEAD = 8;

const seriesId = (id: string, i: number) => (i === 0 ? id : `${id}-${i}`);

export type RecapSeries = {
  id: string;
  title: string;
  /** Numbers of the period the first notification closes; null when it closes another one. */
  body: string | null;
  genericBody: string;
  data: NotificationPayload;
  /** Local time of the i-th notification. */
  at: (i: number) => number;
};

export async function cancelRecapSeries(id: string): Promise<void> {
  await Promise.all(Array.from({ length: AHEAD }, (_, i) => cancelNotification(seriesId(id, i))));
}

/**
 * Recap reminders, one dated notification per period. The same ids replace the
 * last ones; no cancel first, since leaving the app can stop this halfway.
 * Not an OS repeat: that would say the same numbers again every period the
 * app stays closed. Only the first carries numbers, later ones a generic line.
 */
export async function scheduleRecapSeries(series: RecapSeries): Promise<boolean> {
  const mod = await prepareNotifications(NOTIFICATION_CHANNELS.digests);
  if (!mod) return false;
  try {
    await Promise.all(
      Array.from({ length: AHEAD }, (_, i) =>
        mod.scheduleNotificationAsync({
          identifier: seriesId(series.id, i),
          content: {
            title: series.title,
            body: (i === 0 && series.body) || series.genericBody,
            sound: 'default',
            data: series.data,
          },
          trigger: {
            type: mod.SchedulableTriggerInputTypes.DATE,
            date: series.at(i),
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
