import { useEffect, useRef } from 'react';
import { router, useSegments, type Href } from 'expo-router';

import { actionForResponse, pathForNotificationAction } from '@/lib/notifications/actions';
import { getNotifications } from '@/lib/notifications/core';
import { createPendingRoute, isAppRouteReady } from '@/lib/notifications/pending-route';
import { pathForNotificationPayload, resolveSessionPath } from '@/lib/notifications/routes';
import { useActiveWorkout } from '@/store/active-workout-store';
import { isNotificationPayload } from '@/lib/notifications/types';
import { cancelRestCompleteNotification, scheduleRestCompleteNotification } from '@/lib/rest-notification';
import { signalRestRequest } from '@/lib/rest-timer-signal';
import { queueInboxRead } from '@/lib/push/inbox-reads';

// App-lifetime: a cold-start tap outlives the first render's effects.
const pendingRoute = createPendingRoute((path) => {
  try {
    router.push(resolveSessionPath(path, useActiveWorkout.getState().activeLogId) as Href);
  } catch {
    // Navigator gone mid-flush; the tap is dropped rather than retried forever.
  }
});

/**
 * Handle taps on local (and later remote) notifications via typed payloads.
 * Action buttons (+1 min / Skip / View routines) are consumed here; body
 * taps fall through to payload deep-linking. Cold start: consume last
 * response once. Warm: listen for responses. Either way the target waits in
 * `pendingRoute` until the gate has routed into the app (#151).
 */
export function useNotificationRouting() {
  const handledResponseId = useRef<string | null>(null);
  const ready = isAppRouteReady(useSegments());

  useEffect(() => {
    pendingRoute.setReady(ready);
  }, [ready]);

  useEffect(() => {
    const mod = getNotifications();
    if (!mod) return;

    const handleResponse = (response: {
      actionIdentifier?: string;
      notification: {
        /** Delivery timestamp — same on a cold-start replay, new on a re-fire. */
        date?: number;
        request: { identifier: string; content: { data?: unknown } };
      };
    } | null) => {
      if (!response) return;
      const request = response.notification.request;
      // Rest alerts reuse one schedule id, so key on the delivery too: a
      // re-fired alert must be handled again, a cold-start replay must not.
      const key = `${request.identifier}:${response.notification.date ?? ''}`;
      if (handledResponseId.current === key) return;
      handledResponseId.current = key;
      const data = request.content.data;
      const action = actionForResponse(response.actionIdentifier, data);
      if (action?.kind === 'snooze_rest') {
        // Snooze both sides. The scheduled alert is re-armed here because the
        // response arrives as the app opens, and the in-app countdown is
        // handed to the session screen through the signal bus (it starts on
        // mount if the screen was not alive yet).
        signalRestRequest({ seconds: action.seconds, sessionId: action.sessionId });
        void (async () => {
          await cancelRestCompleteNotification();
          await scheduleRestCompleteNotification(action.seconds, { sessionId: action.sessionId });
        })();
        const path = pathForNotificationAction(action);
        if (path) pendingRoute.navigate(path);
        return;
      }
      if (action?.kind === 'skip_rest') {
        void cancelRestCompleteNotification();
        return;
      }
      if (action) {
        const path = pathForNotificationAction(action);
        if (path) pendingRoute.navigate(path);
        return;
      }
      if (isNotificationPayload(data)) {
        // Opening an inbox push reads the item, as a tap in the inbox does.
        if (data.type === 'inbox') queueInboxRead(data.id);
        const path = pathForNotificationPayload(data);
        if (path) pendingRoute.navigate(path);
      }
    };

    // Sync getter is the supported API in expo-notifications 58 (the async
    // one is a deprecated wrapper); it throws where the native module lacks it.
    try {
      handleResponse(mod.getLastNotificationResponse());
    } catch {
      // Unsupported runtime: warm taps still arrive through the listener.
    }

    const sub = mod.addNotificationResponseReceivedListener((response) => {
      handleResponse(response);
    });
    return () => sub.remove();
  }, []);
}
