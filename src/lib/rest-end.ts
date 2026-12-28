import { cancelRestCompleteNotification } from '@/lib/rest-notification';
import { hideRestOngoing } from '@/lib/rest-ongoing/notify';
import { saveRest } from '@/lib/rest-saved';
import { REST_TIMER_IDLE, useRestTimerStore } from '@/store/rest-timer-store';

/**
 * End a workout's rest from outside its screen: deleted on Home, there is
 * nothing left to rest for, so its bar, its alarm and its notification go too.
 */
export async function endRestOf(logId: number): Promise<void> {
  if (useRestTimerStore.getState().sessionId === logId) useRestTimerStore.setState(REST_TIMER_IDLE);
  await Promise.all([saveRest(null), cancelRestCompleteNotification(), hideRestOngoing()]).catch(() => {});
}
