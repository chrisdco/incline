import { Platform } from 'react-native';

import { planNudges, type PlanNudgeInput } from '@/contracts/plans/plan-nudges';
import { getNotifications, prepareNotifications } from '@/lib/notifications/core';
import { NOTIFICATION_CHANNELS, type NotificationPayload } from '@/lib/notifications/types';

const PREFIX = 'plan-';

/** Cancel every scheduled plan reminder (ids start with `plan-`). */
export async function cancelPlanReminders(): Promise<void> {
  const mod = getNotifications();
  if (!mod) return;
  try {
    const all = await mod.getAllScheduledNotificationsAsync();
    await Promise.all(all.filter((n) => n.identifier.startsWith(PREFIX)).map((n) => mod.cancelScheduledNotificationAsync(n.identifier)));
  } catch {
    // Nothing scheduled or the module is unavailable; nothing to cancel.
  }
}

/**
 * Idempotent: cancel all plan reminders, then schedule the next ~week from the
 * plan contract (one per day at most). Called on open, on plan changes and
 * when the toggle flips; the OS keeps them if the app isn't opened.
 */
export async function syncPlanReminders(
  input: (PlanNudgeInput & { programId: number }) | null,
): Promise<boolean> {
  await cancelPlanReminders();
  if (!input) return true;
  const nudges = planNudges(input);
  if (!nudges.length) return true;
  const mod = await prepareNotifications(NOTIFICATION_CHANNELS.workoutReminders);
  if (!mod) return false;
  const data: NotificationPayload = { type: 'plan_reminder', programId: input.programId };
  try {
    await Promise.all(
      nudges.map((n) =>
        mod.scheduleNotificationAsync({
          identifier: n.id,
          content: { title: n.title, body: n.body, sound: 'default', data },
          trigger: {
            type: mod.SchedulableTriggerInputTypes.DATE,
            date: n.at,
            ...(Platform.OS === 'android' ? { channelId: NOTIFICATION_CHANNELS.workoutReminders } : {}),
          },
        }),
      ),
    );
    return true;
  } catch {
    return false;
  }
}
