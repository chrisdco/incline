import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient, type InfiniteData, type QueryClient } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';

import { useAppAuth } from '@/auth/use-app-auth';
import { EXPORT_PHOTO_SECONDS, NO_FRIENDS, readFriends, readPhotos, type ExportFriends } from '@/contracts/export/parts';
import { MEDIA_BUCKET } from '@/contracts/social/media';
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
import { queryClient } from '@/lib/query-client';
import { useFriends } from '@/store/friends-store';
import { getAuthedSupabase, type GetToken } from '@/sync/supabase-auth';

/**
 * Friends (docs/decisions/FRIENDS.md). Server data read through the social_*
 * functions (supabase/social.sql), which decide what this person may see.
 * Every change needs a connection and shows the server's answer: who sees
 * what must never look changed on the phone while the server disagrees.
 */
export const SOCIAL_KEY = ['social'] as const;

export type Rpc = (fn: string, args: Record<string, unknown>) => unknown;
/** The dev sign-in has no server: a walk brings its own (web/src/lib/demo/friends.mjs). */
export const devServer = (): Rpc | undefined =>
  isDevAuthBypassEnabled() ? (globalThis as { walkServer?: Rpc }).walkServer : undefined;

export async function rpc(getToken: GetToken, fn: string, args: Record<string, unknown> = {}): Promise<unknown> {
  const dev = devServer();
  if (dev) return dev(fn, args);
  const db = await getAuthedSupabase(getToken);
  if (!db) throw new Error('signed_out');
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error('failed');
  return data;
}

export function useSocialQuery<T>(key: readonly unknown[], read: (call: (fn: string, args?: Record<string, unknown>) => Promise<unknown>) => Promise<T>, enabled = true, subscribed = true, placeholderData?: typeof keepPreviousData) {
  const { isSignedIn, userId, getToken } = useAppAuth();
  return useQuery({
    queryKey: [...SOCIAL_KEY, userId, ...key],
    queryFn: () => read((fn, args) => rpc(getToken, fn, args)),
    enabled: isSignedIn && enabled,
    subscribed,
    placeholderData,
    staleTime: 30_000,
    retry: 1,
  });
}

export function useSocialMe(enabled = true, onFocus = true) {
  const { userId } = useAppAuth();
  return useSocialQuery(['me'], async (call): Promise<SocialMe> => {
    const { wipes, save } = useFriends.getState();
    const me = parseSocialMe(await call('social_me'));
    if (!me) throw new Error('failed');
    if (userId) save(userId, wipes, { me });
    return me;
  }, enabled, onFocus);
}

/**
 * The server's answer, else the last one it gave this account: for what must
 * also work offline. `ifOn`: someone who has Friends off isn't asked about it
 * again; turning it on goes through a screen that asks.
 */
export function useKnownMe(enabled = true, ifOn = false): SocialMe | null {
  const { userId } = useAppAuth();
  const kept = useFriends((s) => (s.userId === userId ? s.me : null));
  return useSocialMe(enabled && !(ifOn && kept?.on === false)).data ?? kept;
}

type Cursor = { at: string; id: string } | null;
/** `next` is fixed when the page arrives: cards taken out later must not look like the end of the list. */
export type Page = { items: SharedWorkout[]; next?: Cursor };
export type Pages = InfiniteData<Page>;
async function readPage(getToken: GetToken, handle: string | null, from: Cursor): Promise<Page> {
  const items = parseSharedWorkouts(await rpc(getToken, 'social_feed', { p_handle: handle, p_before: from?.at ?? null, p_before_id: from?.id ?? null, p_limit: SOCIAL_LIMITS.page }));
  const last = items[items.length - 1];
  return { items, next: last && items.length >= SOCIAL_LIMITS.page ? { at: last.startedAt, id: last.id } : undefined };
}
export const feedKey = (userId: string | null) => [...SOCIAL_KEY, userId, 'feed'];
export const commentsKey = (userId: string | null, workout?: string) => [...SOCIAL_KEY, userId, 'comments', ...(workout ? [workout] : [])];

/**
 * One workout changed: on every list and page that has it, and on the card
 * kept for offline. Its age and any error stay as they were (it wasn't read
 * again), and an answer already on its way, from before the change, is asked
 * for anew.
 */
export function patchCards(userId: string, id: string, patch: (w: SharedWorkout) => SharedWorkout) {
  const all = (w: SharedWorkout) => (w.id === id ? patch(w) : w);
  const queries = queryClient.getQueryCache();
  for (const query of [...queries.findAll({ queryKey: feedKey(userId) }), ...queries.findAll({ queryKey: [...SOCIAL_KEY, userId, 'workouts'] })]) {
    const data = query.state.data as Pages | undefined;
    if (data?.pages.some((p) => p.items.some((w) => w.id === id))) query.setState({ data: { ...data, pages: data.pages.map((p) => ({ ...p, items: p.items.map(all) })) } });
    if (query.state.fetchStatus === 'fetching') void queryClient.invalidateQueries({ queryKey: query.queryKey, exact: true });
  }
  const page = queries.find<SharedWorkout | null>({ queryKey: [...SOCIAL_KEY, userId, 'workout', id] });
  if (page?.state.data) page.setState({ data: patch(page.state.data) });
  useFriends.getState().patchCard(id, patch);
}
const NONE: SharedWorkout[] = [];

/**
 * What the people I follow shared, newest first. Server data, so it is read
 * again when Home comes back into view after a minute; offline the last cards
 * stay, with how old they are.
 */
export function useFriendsFeed(enabled: boolean) {
  const { userId, getToken } = useAppAuth();
  const queryClient = useQueryClient();
  const focused = useIsFocused();
  const kept = useFriends((s) => (s.userId === userId && feedStillKept(s.feedAt, Date.now()) ? s.feed : NONE));
  const keptAt = useFriends((s) => s.feedAt);
  const q = useInfiniteQuery({
    queryKey: feedKey(userId),
    queryFn: async ({ pageParam }) => {
      const { wipes, save } = useFriends.getState();
      const page = await readPage(getToken, null, pageParam);
      if (!pageParam && userId) save(userId, wipes, { feed: page.items });
      return page;
    },
    initialPageParam: null as Cursor,
    getNextPageParam: (last) => last.next,
    enabled,
    subscribed: focused,
    // Reading again reads every loaded page. Someone back from a card further down keeps their place instead.
    staleTime: (query) => ((query.state.data?.pages.length ?? 0) > 1 ? 600_000 : 60_000),
    retry: 1,
  });
  const items = !enabled ? NONE : q.data ? q.data.pages.flatMap((p) => p.items) : kept;
  return {
    items,
    /** Nothing to show yet, and an answer is on its way. */
    loading: enabled && q.isPending && !items.length,
    failed: enabled && q.isError,
    /** When what is shown was read. */
    readAt: q.data ? q.dataUpdatedAt : keptAt,
    more: enabled && q.hasNextPage,
    loadingMore: enabled && q.isFetchingNextPage,
    /** Older ones could not be read: they no longer hold back my own. */
    stuck: enabled && q.isFetchNextPageError,
    loadMore: () => {
      if (q.hasNextPage && !q.isFetching) void q.fetchNextPage();
    },
    /** From the top of the list, so only the first page: older ones load again on the way down. */
    refresh: () => {
      if (!enabled) return Promise.resolve();
      queryClient.setQueryData<Pages>(feedKey(userId), (old) => old && { pages: old.pages.slice(0, 1), pageParams: old.pageParams.slice(0, 1) });
      return q.refetch();
    },
  };
}

/** One workout with every set. data null: no longer shared. `card` is what the list already showed of it. */
export function useSharedWorkout(id: string | null) {
  const { userId } = useAppAuth();
  const queryClient = useQueryClient();
  const kept = useFriends((s) => (s.userId === userId ? s.feed.find((w) => w.id === id) : undefined));
  const query = useSocialQuery(['workout', id], async (call) => parseSharedWorkouts([await call('social_workout', { p_id: id })])[0] ?? null, id != null);
  const card = [feedKey(userId), [...SOCIAL_KEY, userId, 'workouts']]
    .flatMap((queryKey) => queryClient.getQueriesData<Pages>({ queryKey }))
    .flatMap(([, data]) => data?.pages.flatMap((p) => p.items) ?? [])
    .find((w) => w.id === id);
  return { query, card: card ?? kept ?? null };
}

/** Unfollowed or blocked: gone from the phone now, not at the next refresh. */
function dropPerson(queryClient: QueryClient, userId: string | null, handle: string) {
  useFriends.getState().drop(handle);
  queryClient.setQueryData<Pages>(feedKey(userId), (old) => old && { ...old, pages: old.pages.map((p) => ({ ...p, items: p.items.filter((w) => w.handle !== handle) })) });
  // Setting it made it look fresh.
  void queryClient.invalidateQueries({ queryKey: feedKey(userId) });
  queryClient.removeQueries({ queryKey: [...SOCIAL_KEY, userId, 'workout'] });
  void queryClient.invalidateQueries({ queryKey: [...SOCIAL_KEY, userId, 'credits'] });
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
    queryFn: ({ pageParam }) => readPage(getToken, handle, pageParam),
    initialPageParam: null as Cursor,
    getNextPageParam: (last) => last.next,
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
    const photos = async () =>
      readPhotos(await rpc(getToken, 'media_mine'), async (paths) => {
        const db = await getAuthedSupabase(getToken);
        const { data, error } = (await db?.storage.from(MEDIA_BUCKET).createSignedUrls(paths, EXPORT_PHOTO_SECONDS)) ?? {};
        if (error || !data) throw new Error('failed');
        return data.map((d) => d.signedUrl);
      });
    return readFriends((kind) => rpc(getToken, 'social_list', { p_kind: kind }), () => rpc(getToken, 'comments_export'), photos).catch(() => null);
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
