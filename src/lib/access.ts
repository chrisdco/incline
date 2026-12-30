import { useQuery } from '@tanstack/react-query';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { useAppAuth } from '@/auth/use-app-auth';
import { FEATURES, parseClientAccess, showsAnyAi, showsFeature, type ClientAccess, type FeatureKey } from '@/contracts/access/features';
import { parseStartingDefaults, type StartingDefaults } from '@/contracts/access/invites';
import { kvStorage } from '@/db/kv';
import { isDevAuthBypassEnabled, SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/env';
import type { GetToken } from '@/sync/supabase-auth';

/**
 * What this account can use (docs/decisions/ACCESS.md), from the `people`
 * function. Only hides what is off; the server enforces. The last answer is
 * kept on the phone for offline launches, tied to the account it was for.
 */
type State = { userId: string | null; access: ClientAccess | null; save: (userId: string, access: ClientAccess) => void };

const useAccessStore = create<State>()(
  persist((set) => ({ userId: null, access: null, save: (userId, access) => set({ userId, access }) }), {
    name: 'access',
    storage: createJSONStorage(() => kvStorage),
    partialize: (s) => ({ userId: s.userId, access: s.access }),
    merge: (persisted, current) => {
      const p = (persisted ?? {}) as { userId?: unknown; access?: unknown };
      return { ...current, userId: typeof p.userId === 'string' ? p.userId : null, access: parseClientAccess(p.access) };
    },
  }),
);

type MyAccess = { access: ClientAccess; starting: StartingDefaults };

async function fetchAccess(getToken: GetToken): Promise<MyAccess> {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) throw new Error('unavailable');
  const jwt = await getToken({ template: 'supabase' });
  if (!jwt) throw new Error('signed_out');
  const res = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/functions/v1/people/me`, {
    headers: { Authorization: `Bearer ${jwt}`, apikey: SUPABASE_ANON_KEY },
  });
  const body = res.ok ? ((await res.json()) as { access?: unknown; starting?: unknown }) : null;
  const access = parseClientAccess(body?.access);
  if (!access) throw new Error('failed');
  return { access, starting: parseStartingDefaults(body?.starting) };
}

function useMyAccess() {
  const { isSignedIn, userId, getToken } = useAppAuth();
  return useQuery({
    queryKey: ['access', userId],
    queryFn: async () => {
      const mine = await fetchAccess(getToken);
      if (userId) useAccessStore.getState().save(userId, mine.access);
      return mine;
    },
    enabled: isSignedIn && !!userId,
    retry: 1,
  });
}

/** Reads access once per launch. Mounted once, in the signed-in shell. */
export function useAccessSync(): void {
  useMyAccess();
}

const NO_DEFAULTS: StartingDefaults = {};

/**
 * Starting settings from the profile the person was invited with, for
 * onboarding only. Empty until the server answers, or when offline.
 */
export function useStartingDefaults(): StartingDefaults {
  return useMyAccess().data?.starting ?? NO_DEFAULTS;
}

/** The dev sign-in has no server to ask: everything is on, unless a walk plays a new account. */
function devAccess(): ClientAccess | null {
  if (globalThis.localStorage?.getItem('walk-as') === 'new-account') return null;
  return { status: 'active', features: [...FEATURES] };
}
const DEV = isDevAuthBypassEnabled() ? { access: devAccess() } : null;

function useAccess(): ClientAccess | null {
  const { userId } = useAppAuth();
  const mine = useAccessStore((s) => (s.userId && s.userId === userId ? s.access : null));
  return DEV ? DEV.access : mine;
}

/** False until the server has answered once for this account. */
export function useAccessKnown(): boolean {
  return useAccess() != null || DEV != null;
}

/** Show this feature's entry points? Until the server has answered: what a new account gets. */
export function useFeature(key: FeatureKey): boolean {
  return showsFeature(useAccess(), key);
}

/** Anything AI for this account? Its settings, setup step and wording hang on this. */
export function useAnyAi(): boolean {
  return showsAnyAi(useAccess());
}

export function useAccessPaused(): boolean {
  return useAccess()?.status === 'suspended';
}
