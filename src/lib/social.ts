import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData, type QueryClient } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';

import { useAppAuth } from '@/auth/use-app-auth';
import { NO_FRIENDS, readFriends, type ExportFriends } from '@/contracts/export/parts';
import { feedStillKept } from '@/contracts/social/feed';
import {
  parsePeople,
  parsePersonPage,
  parseSharedWorkouts,
  parseSocialMe,
  SOCIAL_LIMITS,
  type FollowResult,
  type PeopleList,
  type ReportReason,
  type SharedWorkout,
  type SocialMe,
} from '@/contracts/social/people';
import { INBOX_KEY } from '@/lib/inbox';
import { isDevAuthBypassEnabled } from '@/lib/env';
import { useFriends } from '@/store/friends-store';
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
  const { userId } = useAppAuth();
  return useSocialQuery(['me'], async (call): Promise<SocialMe> => {
    const { wipes, save } = useFriends.getState();
    const me = parseSocialMe(await call('social_me'));
    if (!me) throw new Error('failed');
    if (userId) save(userId, wipes, { me });
    return me;
  }, enabled);
}

/** The server's answer, else the last one it gave this account: for what must also work offline. */
export function useKnownMe(enabled = true): SocialMe | null {
  const { userId } = useAppAuth();
  const kept = useFriends((s) => (s.userId === userId ? s.me : null));
  return useSocialMe(enabled).data ?? kept;
}

type Cursor = { at: string; id: string } | null;
const nextCursor = (last: SharedWorkout[]): Cursor | undefined => {
  const w = last[last.length - 1];
  return !w || last.length < SOCIAL_LIMITS.page ? undefined : { at: w.startedAt, id: w.id };
};
const feedKey = (userId: string | null) => [...SOCIAL_KEY, userId, 'feed'];
const NONE: SharedWorkout[] = [];

/**
 * What the people I follow shared, newest first. Server data, so it is read
 * again when Home comes back into view after a minute; offline the last cards
 * stay, with how old they are.
 */
export function useFriendsFeed(enabled: boolean) {
  const { userId, getToken } = useAppAuth();
  const focused = useIsFocused();
  const kept = useFriends((s) => (s.userId === userId && feedStillKept(s.feedAt, Date.now()) ? s.feed : NONE));
  const keptAt = useFriends((s) => s.feedAt);
  const q = useInfiniteQuery({
    queryKey: feedKey(userId),
    queryFn: async ({ pageParam }) => {
      const { wipes, save } = useFriends.getState();
      const page = parseSharedWorkouts(await rpc(getToken, 'social_feed', { p_before: pageParam?.at ?? null, p_before_id: pageParam?.id ?? null, p_limit: SOCIAL_LIMITS.page }));
      if (!pageParam && userId) save(userId, wipes, { feed: page });
      return page;
    },
    initialPageParam: null as Cursor,
    getNextPageParam: nextCursor,
    enabled,
    subscribed: focused,
    staleTime: 60_000,
    retry: 1,
  });
  const items = !enabled ? NONE : q.data ? q.data.pages.flat() : kept;
  return {
    items,
    /** Nothing to show yet, and an answer is on its way. */
    loading: enabled && q.isPending && !items.length,
    failed: enabled && q.isError,
    /** When what is shown was read. */
    readAt: q.data ? q.dataUpdatedAt : keptAt,
    more: enabled && q.hasNextPage,
    loadMore: () => {
      if (q.hasNextPage && !q.isFetching) void q.fetchNextPage();
    },
    refresh: () => (enabled ? q.refetch() : Promise.resolve()),
  };
}

/** One workout with every set. data null: no longer shared. `card` is what the list already showed of it. */
export function useSharedWorkout(id: string | null) {
  const { userId } = useAppAuth();
  const queryClient = useQueryClient();
  const kept = useFriends((s) => (s.userId === userId ? s.feed.find((w) => w.id === id) : undefined));
  const query = useSocialQuery(['workout', id], async (call) => parseSharedWorkouts([await call('social_workout', { p_id: id })])[0] ?? null, id != null);
  const card = [feedKey(userId), [...SOCIAL_KEY, userId, 'workouts']]
    .flatMap((queryKey) => queryClient.getQueriesData<InfiniteData<SharedWorkout[]>>({ queryKey }))
    .flatMap(([, data]) => data?.pages.flat() ?? [])
    .find((w) => w.id === id);
  return { query, card: card ?? kept ?? null };
}

/** Unfollowed or blocked: gone from the phone now, not at the next refresh. */
function dropPerson(queryClient: QueryClient, userId: string | null, handle: string) {
  useFriends.getState().drop(handle);
  queryClient.setQueryData<InfiniteData<SharedWorkout[]>>(feedKey(userId), (old) => old && { ...old, pages: old.pages.map((p) => p.filter((w) => w.handle !== handle)) });
  queryClient.removeQueries({ queryKey: [...SOCIAL_KEY, userId, 'workout'] });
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
      parseSharedWorkouts(await rpc(getToken, 'social_feed', { p_handle: handle, p_before: pageParam?.at ?? null, p_before_id: pageParam?.id ?? null, p_limit: SOCIAL_LIMITS.page })),
    initialPageParam: null as Cursor,
    getNextPageParam: nextCursor,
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
  const { userId, getToken } = useAppAuth();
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
  const gone = async (work: Promise<boolean>, handle: string) => {
    const ok = await work;
    if (ok) dropPerson(queryClient, userId, handle);
    return ok;
  };
  const done = async (fn: string, handle: string, more: Record<string, unknown> = {}, inbox = false) =>
    (await change(fn, { p_handle: handle, ...more }, inbox)) === true;

  return {
    set: async (patch: { on?: boolean; findable?: boolean; shareOlder?: boolean }) =>
      parseSocialMe(await change('social_set', { p_on: patch.on ?? null, p_findable: patch.findable ?? null, p_share_older: patch.shareOlder ?? null })),
    follow: async (handle: string) => (await change('social_follow', { p_handle: handle })) as FollowResult | null,
    unfollow: (handle: string) => gone(done('social_unfollow', handle), handle),
    answer: (handle: string, accept: boolean) => done('social_answer', handle, { p_accept: accept }, true),
    removeFollower: (handle: string) => done('social_remove_follower', handle),
    block: (handle: string) => gone(done('social_block', handle, {}, true), handle),
    unblock: (handle: string) => done('social_unblock', handle),
    report: (handle: string, reason: ReportReason, note: string) => done('social_report', handle, { p_reason: reason, p_note: note }),
  };
}
