import { useQuery, useQueryClient } from '@tanstack/react-query';

import { useAppAuth } from '@/auth/use-app-auth';
import { COACH_LINK_COLUMNS, parseCoachLink, type CoachLink, type CoachScope } from '@/contracts/people/coach';
import { INBOX_KEY } from '@/lib/inbox';
import { devServer, rpc } from '@/lib/social';
import { getAuthedSupabase } from '@/sync/supabase-auth';

/**
 * Who coaches this person (docs/decisions/PEOPLE.md §2). Server data read
 * with their own token; every change needs a connection, because what someone
 * shares must never look changed on the phone while the server still shares it.
 */
const LINKS_KEY = ['relationships'] as const;

/** Links that are waiting for an answer or active, newest first. */
export function useCoachLinks() {
  const { isSignedIn, userId, getToken } = useAppAuth();
  return useQuery({
    queryKey: [...LINKS_KEY, userId],
    queryFn: async (): Promise<CoachLink[]> => {
      const dev = devServer();
      if (dev) return (dev('coach_links', {}) as unknown[]).flatMap((row) => parseCoachLink(row) ?? []);
      const db = await getAuthedSupabase(getToken);
      if (!db) throw new Error('signed_out');
      const { data, error } = await db
        .from('relationships')
        .select(COACH_LINK_COLUMNS)
        .eq('to_user', userId)
        .eq('kind', 'coach')
        .neq('status', 'ended')
        .order('created_at', { ascending: false });
      if (error) throw new Error('failed');
      return (data as unknown[]).flatMap((row) => parseCoachLink(row) ?? []);
    },
    enabled: isSignedIn && !!userId,
    staleTime: 30_000,
    retry: 1,
  });
}

export function useCoachActions(id: string) {
  const { getToken } = useAppAuth();
  const queryClient = useQueryClient();

  /** False when nothing changed on the server: offline, or the link is gone. */
  const call = async (fn: string, args: Record<string, unknown>): Promise<boolean> => {
    const changed = await rpc(getToken, fn, { p_id: id, ...args }).catch(() => false);
    void queryClient.invalidateQueries({ queryKey: LINKS_KEY });
    return changed === true;
  };

  return {
    answer: (accept: boolean, scopes: readonly CoachScope[]) => call('coach_answer', { p_accept: accept, p_scopes: scopes }),
    /** One at a time: the server keeps the scopes this app doesn't know. */
    setScope: (scope: CoachScope, on: boolean) => call('coach_set_scope', { p_scope: scope, p_on: on }),
    end: () => call('coach_end', {}),
    /** Opening the link is reading its note. */
    markSeen: async () => {
      const db = await getAuthedSupabase(getToken).catch(() => null);
      const note = await db?.from('inbox_items').update({ read_at: new Date().toISOString() }).eq('kind', 'coach_invite').eq('data->>link', id).is('read_at', null).select('id');
      if (note?.data?.length) void queryClient.invalidateQueries({ queryKey: INBOX_KEY });
    },
  };
}
