import type { SupabaseClient } from '@supabase/supabase-js';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useShallow } from 'zustand/react/shallow';

import { useAppAuth } from '@/auth/use-app-auth';
import { stepPrefs } from '@/contracts/coaching/load-step';
import { listOpenSuggestions, listSuggestionsSince, lookAtSuggestion, saveSuggestions, SUGGESTION_COLUMNS, suggestionSent, suggestionsToSend, type LoadPrefs, type ServerSuggestion } from '@/db/queries/coach-suggestions';
import { wipeCount } from '@/db/wipes';
import { useDbQuery } from '@/hooks/use-data';
import { INBOX_KEY } from '@/lib/inbox';
import { TABLES } from '@/lib/query-keys';
import { devServer, type Rpc } from '@/lib/social';
import { useSettings } from '@/store/settings-store';
import { getAuthedSupabase } from '@/sync/supabase-auth';

/**
 * A coach's suggestions, to and from the server. They are read and answered
 * from the phone's own copy; what was decided offline goes out before the
 * newer copy comes in, so it is never overwritten.
 */
const KEY = ['coach-suggestions'] as const;
/** Open ones and recent answers: another phone needs the weights that count. */
const KEEP = 50;

interface Server {
  call: Rpc;
  list: () => Promise<unknown>;
}

const serverOf = (db: SupabaseClient, userId: string): Server => ({
  call: async (fn, args) => {
    const { data, error } = await db.rpc(fn, args);
    if (error) throw new Error('failed');
    return data;
  },
  list: async () => {
    const { data, error } = await db.from('coach_suggestions').select(SUGGESTION_COLUMNS).eq('to_user', userId).order('updated_at', { ascending: false }).limit(KEEP);
    if (error) throw new Error('failed');
    return data;
  },
});

let running: { userId: string; done: Promise<void>; again: boolean } | null = null;

/** One at a time: two at once could put an older answer over a newer one. `mine` turns false when the account changes. */
function exchange(userId: string, server: Server, mine: () => Promise<boolean>): Promise<void> {
  // Asked while one runs: something may have been answered since it read the list, so it goes round once more.
  if (running?.userId === userId) {
    running.again = true;
    return running.done;
  }
  const round = async () => {
    for (const s of await suggestionsToSend()) {
      const now = await server.call('coach_suggestion_answer', { p_id: s.id, p_status: s.status, p_taken: s.taken, p_answer: s.answer });
      if (!(await mine())) return;
      await suggestionSent(s.id, s.changedAt, String(now));
    }
    const list = await server.list();
    if (await mine()) await saveSuggestions(list as ServerSuggestion[]);
  };
  const me = { userId, again: false, done: Promise.resolve() };
  me.done = (async () => {
    await round();
    if (me.again && (await suggestionsToSend()).length) await round();
  })().finally(() => {
    if (running === me) running = null;
  });
  running = me;
  return me.done;
}

/** With the sync, for whatever was decided offline. */
export function syncSuggestions(client: SupabaseClient, userId: string, stillOwner: () => Promise<void>): Promise<void> {
  return exchange(userId, serverOf(client, userId), () => stillOwner().then(() => true, () => false));
}

/** Asks the server while a screen that shows them is open; the screens read the phone's copy. */
export function useSuggestionsFresh() {
  const { isSignedIn, userId, getToken } = useAppAuth();
  return useQuery({
    queryKey: [...KEY, userId],
    queryFn: async () => {
      const dev = devServer();
      const db = dev ? null : await getAuthedSupabase(getToken);
      if (!dev && !db) throw new Error('signed_out');
      const wipes = wipeCount();
      await exchange(userId!, dev ? { call: async (fn, args) => dev(fn, args), list: async () => dev('coach_suggestions', {}) } : serverOf(db!, userId!), async () => wipeCount() === wipes);
      return true;
    },
    enabled: isSignedIn && !!userId,
    staleTime: 60_000,
    retry: 1,
  });
}

export function useOpenSuggestions() {
  return useDbQuery(TABLES.coachSuggestions, ['open'], () => listOpenSuggestions());
}

/** What this coach suggested and what became of it. */
export function useSuggestionsSince(since: number) {
  return useDbQuery(TABLES.coachSuggestions, ['since', since], () => listSuggestionsSince(since));
}

export function useLoadPrefs(): LoadPrefs {
  const unit = useSettings((s) => s.unit);
  const exerciseWeightUnits = useSettings((s) => s.exerciseWeightUnits);
  const steps = useSettings(useShallow(stepPrefs));
  return { unit, exerciseWeightUnits, steps };
}

export function useSuggestionLook(id: string, prefs: LoadPrefs) {
  return useDbQuery([...TABLES.coaching, 'programs', 'program_workouts'], ['suggestion', id, prefs], () => lookAtSuggestion(id, prefs));
}

/** After an answer: sent now when there is a connection, and its note leaves the inbox. */
export function useSendAnswers() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: KEY }).then(() => queryClient.invalidateQueries({ queryKey: INBOX_KEY }));
  };
}
