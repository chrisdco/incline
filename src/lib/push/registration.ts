import { Platform } from 'react-native';

import { isExpoPushToken, PUSH_CHANNEL_ID, PUSH_CHANNEL_NAME } from '@/contracts/inbox/push';
import { isDevAuthBypassEnabled } from '@/lib/env';
import { getNotifications, type NotificationsModule } from '@/lib/notifications/core';
import { tokenErrorStatus } from '@/lib/push/token-error';
import { supabase } from '@/lib/supabase';
import { usePushStore, type PushStatus } from '@/store/push-store';
import { getAuthedSupabase, type GetToken } from '@/sync/supabase-auth';

/**
 * Makes the server match what this phone wants (src/store/push-store.ts).
 *
 * Runs on launch, when the toggles or the signed-in person change, when the
 * push token rotates, and on foreground while a previous run didn't finish.
 * Every run re-registers, which is one small RPC: a token the server dropped
 * (receipt said uninstalled, 10-device cap) comes back, and a toggle changed
 * offline is applied. Never prompts; only the Notifications toggle asks.
 */

let projectIdCache: string | null | undefined;
function projectId(): string | null {
  if (projectIdCache === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy: native module, absent in tests
      const Constants = (require('expo-constants') as typeof import('expo-constants')).default;
      const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
      projectIdCache = extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? null;
    } catch {
      projectIdCache = null;
    }
  }
  return projectIdCache;
}

let appVersionCache: string | null | undefined;
function appVersion(): string | null {
  if (appVersionCache === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy: native module, absent in tests
      appVersionCache = (require('expo-application') as { nativeApplicationVersion: string | null }).nativeApplicationVersion ?? null;
    } catch {
      appVersionCache = null;
    }
  }
  return appVersionCache;
}

/** Android needs a channel before the permission prompt can show (Android 13+) and before a token. */
async function ensureInboxChannel(mod: NotificationsModule): Promise<void> {
  if (Platform.OS !== 'android') return;
  await mod.setNotificationChannelAsync(PUSH_CHANNEL_ID, {
    name: PUSH_CHANNEL_NAME,
    importance: mod.AndroidImportance.DEFAULT,
    sound: 'default',
    showBadge: true,
  });
}

async function permissionGranted(mod: NotificationsModule): Promise<boolean> {
  const p = await mod.getPermissionsAsync();
  return p.granted || p.ios?.status === mod.IosAuthorizationStatus.PROVISIONAL;
}

/**
 * The toggle's "on": create the channel, then ask. Returns what the person
 * chose; 'unavailable' when this runtime has no notifications (Expo Go Android).
 */
export async function requestPushPermission(): Promise<'granted' | 'denied' | 'unavailable'> {
  const mod = getNotifications();
  if (!mod) return 'unavailable';
  try {
    await ensureInboxChannel(mod);
    if (await permissionGranted(mod)) return 'granted';
    const asked = await mod.requestPermissionsAsync();
    return asked.granted || asked.ios?.status === mod.IosAuthorizationStatus.PROVISIONAL ? 'granted' : 'denied';
  } catch {
    return 'denied';
  }
}

async function fetchExpoToken(mod: NotificationsModule): Promise<{ token: string } | { status: PushStatus }> {
  const id = projectId();
  if (!id) return { status: 'unsupported' };
  try {
    const { data } = await mod.getExpoPushTokenAsync({ projectId: id });
    return isExpoPushToken(data) ? { token: data } : { status: 'unsupported' };
  } catch (e) {
    return { status: tokenErrorStatus(e instanceof Error ? e.message : String(e)) };
  }
}

/** Remove queued tokens on the server. Works signed out (the token is the key). */
async function flushForget(): Promise<void> {
  const { forget, dropForget } = usePushStore.getState();
  if (!forget.length || !supabase) return;
  const done: string[] = [];
  for (const token of forget) {
    try {
      const { error } = await supabase.rpc('push_token_forget', { p_token: token });
      if (!error) done.push(token);
    } catch {
      // Offline: kept for the next run.
    }
  }
  if (done.length) dropForget(done);
}

/** Stop pushing to this phone: forget the registered token, now or on a later run. */
async function forgetRegistered(): Promise<void> {
  const { registered, queueForget, markRegistered } = usePushStore.getState();
  if (registered) {
    queueForget(registered.token);
    markRegistered(null);
  }
  await flushForget();
}

let running: Promise<void> | null = null;
let again: { userId: string | null; getToken: GetToken } | null = null;

/** Single-flight: a call during a run queues one more run with the newest inputs. */
export function syncPush(input: { userId: string | null; getToken: GetToken }): Promise<void> {
  if (running) {
    again = input;
    return running;
  }
  running = (async () => {
    let next: typeof again = input;
    while (next) {
      const current = next;
      again = null;
      try {
        await syncOnce(current);
      } catch {
        usePushStore.getState().setStatus('pending');
      }
      next = again;
    }
  })().finally(() => {
    running = null;
  });
  return running;
}

async function syncOnce({ userId, getToken }: { userId: string | null; getToken: GetToken }): Promise<void> {
  const store = usePushStore.getState();
  if (!store.enabled) {
    store.setStatus('off');
    await forgetRegistered();
    return;
  }
  const mod = getNotifications();
  if (!mod) {
    store.setStatus('unsupported');
    return;
  }
  // Permission first: it is the one thing the person can fix right here
  // (the Settings chip), so it wins over "sign in".
  if (!(await permissionGranted(mod))) {
    // Blocked in system settings: pushes would arrive and be hidden, so the
    // server forgets this phone until permission comes back (foreground re-run).
    store.setStatus('denied');
    await forgetRegistered();
    return;
  }
  if (!userId || isDevAuthBypassEnabled()) {
    store.setStatus('no_account');
    await forgetRegistered();
    return;
  }
  await ensureInboxChannel(mod);
  const got = await fetchExpoToken(mod);
  if (!('token' in got)) {
    store.setStatus(got.status);
    await flushForget();
    return;
  }
  const { token } = got;
  // Turned off then on again while offline: this token is wanted after all.
  usePushStore.getState().dropForget([token]);

  const db = await getAuthedSupabase(getToken);
  if (!db) {
    store.setStatus('pending');
    return;
  }
  const { error } = await db.rpc('push_token_register', {
    p_token: token,
    p_platform: Platform.OS === 'ios' ? 'ios' : 'android',
    p_muted: usePushStore.getState().mutedKinds,
    p_app_version: appVersion(),
  });
  if (error) {
    store.setStatus('pending');
    return;
  }
  const previous = usePushStore.getState().registered;
  // A rotated token: the old one is dead weight on the server.
  if (previous && previous.token !== token) usePushStore.getState().queueForget(previous.token);
  usePushStore.getState().markRegistered({ token, userId });
  usePushStore.getState().setStatus('ready');
  await flushForget();
}

/**
 * Sign-out: forget this phone on the server before the session ends, so the
 * next person on it never sees the last one's notes. Offline, the token
 * stays queued and goes on the next launch. Bounded so sign-out never hangs.
 */
export async function forgetPushOnSignOut(): Promise<void> {
  await Promise.race([forgetRegistered(), new Promise<void>((resolve) => setTimeout(resolve, 4000))]).catch(() => undefined);
}
