import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { sanitizeMutedKinds } from '@/contracts/inbox/push';
import { kvStorage } from '@/db/kv';

/**
 * Push for inbox items on this phone (docs/decisions/INBOX.md "Push").
 * Device-local, like the other Notifications toggles: what this phone wants
 * is kept here and `syncPush` (src/lib/push/registration.ts) makes the server
 * match it, so a toggle changed offline is applied on the next launch or
 * foreground instead of being lost.
 *
 * - `enabled` / `mutedKinds`: the person's choice for this phone.
 * - `registered`: the token the server last accepted and for whom, so sign-out
 *   and "off" know what to forget.
 * - `forget`: tokens still to remove on the server (sign-out or "off" while
 *   offline). Retried until the server confirms.
 * - `status`: what the last sync found; not persisted.
 */
export type PushStatus =
  /** Off on this phone. */
  | 'off'
  /** Not checked yet this launch. */
  | 'checking'
  /** The server has this phone. */
  | 'ready'
  /** Saved here; the server didn't answer (offline). Retried on foreground. */
  | 'pending'
  /** Notifications are blocked for Incline in system settings. */
  | 'denied'
  /** This build can't get a push token (no FCM setup, Expo Go, web). */
  | 'unsupported'
  /** No account the server knows (signed out, or the dev sign-in bypass). */
  | 'no_account';

interface PushState {
  enabled: boolean;
  mutedKinds: string[];
  registered: { token: string; userId: string } | null;
  forget: string[];
  status: PushStatus;
  setEnabled: (enabled: boolean) => void;
  setKindEnabled: (kind: string, on: boolean) => void;
  setStatus: (status: PushStatus) => void;
  markRegistered: (registered: { token: string; userId: string } | null) => void;
  queueForget: (token: string) => void;
  dropForget: (tokens: string[]) => void;
  /** Account switch: the new person starts with push off and every kind on. */
  reset: () => void;
}

export const usePushStore = create<PushState>()(
  persist(
    (set) => ({
      enabled: false,
      mutedKinds: [],
      registered: null,
      forget: [],
      status: 'checking',
      setEnabled: (enabled) => set({ enabled }),
      setKindEnabled: (kind, on) =>
        set((s) => ({
          mutedKinds: sanitizeMutedKinds(on ? s.mutedKinds.filter((k) => k !== kind) : [...s.mutedKinds, kind]),
        })),
      setStatus: (status) => set({ status }),
      markRegistered: (registered) => set({ registered }),
      queueForget: (token) => set((s) => (s.forget.includes(token) ? s : { forget: [...s.forget, token].slice(-10) })),
      dropForget: (tokens) => set((s) => ({ forget: s.forget.filter((t) => !tokens.includes(t)) })),
      reset: () =>
        set((s) => ({
          enabled: false,
          mutedKinds: [],
          registered: null,
          // A token still on the server for the previous person must still go.
          forget: s.registered && !s.forget.includes(s.registered.token) ? [...s.forget, s.registered.token] : s.forget,
          status: 'off',
        })),
    }),
    {
      name: 'push',
      storage: createJSONStorage(() => kvStorage),
      partialize: (s) => ({ enabled: s.enabled, mutedKinds: s.mutedKinds, registered: s.registered, forget: s.forget }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<PushState>;
        const reg = p.registered;
        return {
          ...current,
          enabled: p.enabled === true,
          mutedKinds: sanitizeMutedKinds(p.mutedKinds),
          registered:
            reg && typeof reg.token === 'string' && typeof reg.userId === 'string' ? { token: reg.token, userId: reg.userId } : null,
          forget: Array.isArray(p.forget) ? p.forget.filter((t): t is string => typeof t === 'string').slice(-10) : [],
        };
      },
    },
  ),
);
