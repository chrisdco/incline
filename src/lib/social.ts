import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAppAuth } from '@/auth/use-app-auth';
import { NO_FRIENDS, readFriends, type ExportFriends } from '@/contracts/export/parts';
import {
  parsePeople,
  parsePersonPage,
  parseSharedWorkouts,
  parseSocialMe,
  SOCIAL_LIMITS,
  type FollowResult,
  type PeopleList,
  type ReportReason,
  type SocialMe,
} from '@/contracts/social/people';
import { INBOX_KEY } from '@/lib/inbox';
import { isDevAuthBypassEnabled } from '@/lib/env';
import { getAuthedSupabase, type GetToken } from '@/sync/supabase-auth';

/**
 * Friends (docs/decisions/FRIENDS.md). Server data read through the social_*
 * functions (supabase/social.sql), which decide what this person may see.
 * Every change needs a connection and shows the server's answer: who sees
 * what must never look changed on the phone while the server disagrees.
 */
export const SOCIAL_KEY = ['social'] as const;

type Rpc = (fn: string, args: Record<string, unknown>) => unknown;
/** The dev sign-in has no server: a walk brings its own (web/src/lib/demo/friends.mjs). */
const devServer = (): Rpc | undefined =>
  isDevAuthBypassEnabled() ? (globalThis as { walkServer?: Rpc }).walkServer : undefined;

async function rpc(getToken: GetToken, fn: string, args: Record<string, unknown> = {}): Promise<unknown> {
  const dev = devServer();
  if (dev) return dev(fn, args);
  const db = await getAuthedSupabase(getToken);
  if (!db) throw new Error('signed_out');
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error('failed');
  return data;
}

function useSocialQuery<T>(key: readonly unknown[], read: (call: (fn: string, args?: Record<string, unknown>) => Promise<unknown>) => Promise<T>, enabled = true) {
  const { isSignedIn, userId, getToken } = useAppAuth();
  return useQuery({
    queryKey: [...SOCIAL_KEY, userId, ...key],
    queryFn: () => read((fn, args) => rpc(getToken, fn, args)),
    enabled: isSignedIn && enabled,
    staleTime: 30_000,
    retry: 1,
  });
}

export function useSocialMe(enabled = true) {
  return useSocialQuery(['me'], async (call): Promise<SocialMe> => {
    const me = parseSocialMe(await call('social_me'));
    if (!me) throw new Error('failed');
    return me;
  }, enabled);
}

export function usePeopleSearch(q: string) {
  const query = q.trim();
  return useSocialQuery(['search', query.toLowerCase()], async (call) => parsePeople(await call('social_search', { p_q: query })), query.replace(/^@+/, '').length >= SOCIAL_LIMITS.searchMin);
}

export function usePeopleList(kind: PeopleList) {
  return useSocialQuery(['list', kind], async (call) => parsePeople(await call('social_list', { p_kind: kind })));
}

/** null: no such person, or not for me. */
export function usePerson(handle: string | null) {
  return useSocialQuery(['person', handle], async (call) => parsePersonPage(await call('social_person', { p_handle: handle })), handle != null);
}

export function usePersonWorkouts(handle: string | null, enabled: boolean) {
  const { userId, getToken } = useAppAuth();
  return useInfiniteQuery({
    queryKey: [...SOCIAL_KEY, userId, 'workouts', handle],
    queryFn: async ({ pageParam }) =>
      parseSharedWorkouts(await rpc(getToken, 'social_workouts', { p_handle: handle, p_before: pageParam, p_limit: SOCIAL_LIMITS.page })),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => (last.length < SOCIAL_LIMITS.page ? undefined : last[last.length - 1]!.startedAt),
    enabled: enabled && handle != null,
    staleTime: 30_000,
    retry: 1,
  });
}

/** Every Friends list, read fresh for a download. null: couldn't reach the server. */
export function useFriendsForExport(): () => Promise<ExportFriends | null> {
  const { isSignedIn, getToken } = useAppAuth();
  return () => {
    if (!isSignedIn || (isDevAuthBypassEnabled() && !devServer())) return Promise.resolve(NO_FRIENDS);
    return readFriends((kind) => rpc(getToken, 'social_list', { p_kind: kind })).catch(() => null);
  };
}

export function useSocialActions() {
  const { getToken } = useAppAuth();
  const queryClient = useQueryClient();

  /** null: offline or refused, nothing changed. */
  const change = async (fn: string, args: Record<string, unknown>, inbox = false): Promise<unknown> => {
    const answer = await rpc(getToken, fn, args).catch(() => null);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: SOCIAL_KEY }),
      inbox ? queryClient.invalidateQueries({ queryKey: INBOX_KEY }) : null,
    ]).catch(() => null);
    return answer;
  };
  const done = async (fn: string, handle: string, more: Record<string, unknown> = {}, inbox = false) =>
    (await change(fn, { p_handle: handle, ...more }, inbox)) === true;

  return {
    set: async (patch: { on?: boolean; findable?: boolean; shareOlder?: boolean }) =>
      parseSocialMe(await change('social_set', { p_on: patch.on ?? null, p_findable: patch.findable ?? null, p_share_older: patch.shareOlder ?? null })),
    follow: async (handle: string) => (await change('social_follow', { p_handle: handle })) as FollowResult | null,
    unfollow: (handle: string) => done('social_unfollow', handle),
    answer: (handle: string, accept: boolean) => done('social_answer', handle, { p_accept: accept }, true),
    removeFollower: (handle: string) => done('social_remove_follower', handle),
    block: (handle: string) => done('social_block', handle, {}, true),
    unblock: (handle: string) => done('social_unblock', handle),
    report: (handle: string, reason: ReportReason, note: string) => done('social_report', handle, { p_reason: reason, p_note: note }),
  };
}
