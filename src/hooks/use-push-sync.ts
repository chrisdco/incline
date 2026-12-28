import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { useAppAuth } from '@/auth/use-app-auth';
import { isInboxPushData, PUSH_READY } from '@/contracts/inbox/push';
import { INBOX_KEY } from '@/lib/inbox';
import { getNotifications } from '@/lib/notifications/core';
import { returnInboxReads, subscribeInboxReads, takeInboxReads } from '@/lib/push/inbox-reads';
import { syncPush } from '@/lib/push/registration';
import { queryClient } from '@/lib/query-client';
import { usePushStore } from '@/store/push-store';
import { getAuthedSupabase, type GetToken } from '@/sync/supabase-auth';

/** Statuses a foreground should retry: the network or a system setting may have changed. */
const RETRY_ON_FOREGROUND = new Set(['pending', 'denied', 'unsupported', 'checking']);

async function markReadNow(getToken: GetToken): Promise<void> {
  const ids = takeInboxReads();
  if (!ids.length) return;
  const db = await getAuthedSupabase(getToken);
  const { error } = db
    ? await db.from('inbox_items').update({ read_at: new Date().toISOString() }).in('id', ids).is('read_at', null)
    : { error: true };
  if (error) {
    returnInboxReads(ids);
    return;
  }
  void queryClient.invalidateQueries({ queryKey: INBOX_KEY });
}

/**
 * Keeps this phone's push registration in step with its toggles and the
 * signed-in person (src/lib/push/registration.ts), and keeps the inbox badge
 * honest when a push lands while the app is open. Mounted once, at the root.
 */
export function usePushSync(): void {
  const { isSignedIn, userId, getToken } = useAppAuth();
  // getToken is a new function every render; the latest one is enough.
  const tokenRef = useRef(getToken);
  useEffect(() => {
    tokenRef.current = getToken;
  });
  const enabled = usePushStore((s) => s.enabled);
  const mutedKey = usePushStore((s) => s.mutedKinds.join(','));
  const who = PUSH_READY && isSignedIn ? userId : null;
  const whoRef = useRef(who);
  useEffect(() => {
    whoRef.current = who;
  });

  useEffect(() => {
    if (!PUSH_READY) return;
    void syncPush({ userId: who, getToken: (o) => tokenRef.current(o) });
    // A cold-start tap queued its read before anyone was signed in here.
    if (who) void markReadNow((o) => tokenRef.current(o));
  }, [who, enabled, mutedKey]);

  useEffect(() => {
    if (!PUSH_READY) return;
    const run = () => void syncPush({ userId: whoRef.current, getToken: (o) => tokenRef.current(o) });
    const appSub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      const { status, forget } = usePushStore.getState();
      if (RETRY_ON_FOREGROUND.has(status) || forget.length) run();
      if (whoRef.current) void markReadNow((o) => tokenRef.current(o));
    });
    const mod = getNotifications();
    // The push service rotated this phone's token: register the new one now.
    const tokenSub = mod?.addPushTokenListener(() => run());
    // A push while the app is open: the inbox badge and list read fresh.
    const receivedSub = mod?.addNotificationReceivedListener((n) => {
      if (isInboxPushData(n.request.content.data)) void queryClient.invalidateQueries({ queryKey: INBOX_KEY });
    });
    const readSub = subscribeInboxReads(() => {
      if (whoRef.current) void markReadNow((o) => tokenRef.current(o));
    });
    return () => {
      appSub.remove();
      tokenSub?.remove();
      receivedSub?.remove();
      readSub();
    };
  }, []);
}
