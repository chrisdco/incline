import { useMemo } from 'react';
import { View } from 'react-native';
import { useIsFocused, useRouter, type Href } from 'expo-router';
import { CloudOff, TriangleAlert } from 'lucide-react-native';

import { Icon } from '@/components/common/icon';
import { SegmentedControl } from '@/components/common/segmented-control';
import { Skeleton } from '@/components/common/skeleton';
import { ErrorState } from '@/components/common/states';
import { Caption } from '@/components/common/text';
import { Tappable } from '@/components/ui/tappable';
import { FEED_VIEWS, mergeFeed, type FeedView } from '@/contracts/social/feed';
import type { SharedWorkout } from '@/contracts/social/people';
import { relativeTime } from '@/db/calc';
import type { FeedWorkoutLog } from '@/db/types';
import type { useWorkoutFeedLogs } from '@/hooks/use-data';
import { useFeature } from '@/lib/access';
import { useAppAuth } from '@/auth/use-app-auth';
import { useMyCounts } from '@/lib/likes';
import { useRefusedComment } from '@/lib/comments';
import { useFriendsFeed, useSocialMe } from '@/lib/social';
import { useFriends } from '@/store/friends-store';

export type HomeRow = { from: 'mine'; item: FeedWorkoutLog } | { from: 'theirs'; item: SharedWorkout };
export const homeRowKey = (r: HomeRow) => `${r.from}-${r.item.id}`;

const VIEWS = [...FEED_VIEWS];
const mineAt = (w: FeedWorkoutLog) => w.startedAt;
const theirsAt = (w: SharedWorkout) => Date.parse(w.startedAt);
const NO_MINE: FeedWorkoutLog[] = [];
/** The same row for the same card, so loading more doesn't draw the ones above again. */
const rows = new WeakMap<object, HomeRow>();
function rowOf(row: HomeRow): HomeRow {
  const known = rows.get(row.item);
  if (known) return known;
  rows.set(row.item, row);
  return row;
}

/**
 * Recent workouts on Home. With Friends off, or nobody followed yet, it is my
 * own list exactly as before; my own never waits for the friends' part.
 */
export function useHomeFeed(mine: ReturnType<typeof useWorkoutFeedLogs>) {
  const follow = useFeature('social.follow');
  const allowed = useFeature('social.feed') && follow;
  const { userId } = useAppAuth();
  const kept = useFriends((s) => (s.userId === userId ? s.me : null));
  // Read again on coming back: a request may have been accepted in the meantime.
  const focused = useIsFocused();
  const asked = useSocialMe(allowed, focused);
  const me = asked.data ?? kept;
  const mixed = allowed && me?.on === true && me.following > 0;
  const chosen = useFriends((s) => s.view);
  const view: FeedView = mixed ? chosen : 'mine';
  const theirs = useFriendsFeed(mixed && view !== 'mine');

  const { items, load } = useMemo(() => {
    const merged = mergeFeed({ items: view === 'following' ? NO_MINE : mine.items, more: view !== 'following' && mine.hasMore }, { items: theirs.items, more: theirs.more && !theirs.stuck }, mineAt, theirsAt);
    return { items: merged.items.map((r) => rowOf(r)), load: merged.load };
  }, [view, mine.items, mine.hasMore, theirs.items, theirs.more, theirs.stuck]);
  // The newest ones: that is where likes come in. Older ones show theirs on their own page.
  const ids = mine.items.slice(0, 40).flatMap((w) => w.uuid ?? []);
  const my = useMyCounts(ids, allowed && me?.on === true && view !== 'following', focused);

  return {
    counts: my.counts,
    rows: items,
    view,
    mixed,
    /** Friends is on, but there is nobody in the list yet. */
    alone: allowed && me?.on === true && me.following === 0,
    theirs,
    refresh: () => Promise.all([allowed ? asked.refetch() : null, theirs.refresh(), my.refresh()]),
    loadMore: () => {
      if (load.mine && !mine.loading) mine.loadMore();
      if (load.theirs) theirs.loadMore();
    },
  };
}

type HomeFeed = ReturnType<typeof useHomeFeed>;

/** Between the heading and the first card: which list, and how old it is when it could not be read again. */
export function FeedHeader({ feed }: { feed: HomeFeed }) {
  const router = useRouter();
  const setView = useFriends((s) => s.setView);
  if (feed.alone) {
    return (
      <>
        <NotSent />
        <Tappable onPress={() => router.push('/(app)/people' as Href)} pressedOpacity={0.6} accessibilityRole="button" className="-mt-2 mb-1 min-h-11 justify-center">
          <Caption className="font-medium text-primary-text">Find people to see their workouts here</Caption>
        </Tappable>
      </>
    );
  }
  if (!feed.mixed) return <NotSent />;
  const { failed, readAt, items } = feed.theirs;
  return (
    <View className="mb-3">
      <NotSent />
      <SegmentedControl values={VIEWS} value={feed.view} onChange={setView} />
      {failed && items.length && readAt ? (
        <View className="mt-3 flex-row items-center gap-2">
          <Icon icon={CloudOff} size={16} color="muted-foreground" />
          <Caption className="shrink">Couldn’t refresh your friends’ workouts. Last updated {relativeTime(readAt)}.</Caption>
        </View>
      ) : null}
    </View>
  );
}

/** A comment the server refused, maybe hours after it was written: here, or nobody would ever know. */
function NotSent() {
  const router = useRouter();
  const refused = useRefusedComment();
  if (!refused) return null;
  return (
    <Tappable onPress={() => router.push(`/(app)/comments/${refused.workout}` as Href)} pressedOpacity={0.6} accessibilityRole="button" className="mb-2 min-h-11 flex-row items-center gap-2">
      <Icon icon={TriangleAlert} size={16} color="muted-foreground" />
      <Caption className="shrink">A comment of yours wasn’t sent.</Caption>
      <Caption className="font-medium text-primary-text">See why</Caption>
    </Tappable>
  );
}

/** After the last card, or instead of the first: friends' workouts on their way, missing or not there yet. */
export function FeedStatus({ feed }: { feed: HomeFeed }) {
  if (!feed.mixed || feed.view === 'mine') return null;
  if (feed.theirs.items.length) {
    if (feed.theirs.loadingMore) return <CardOutline />;
    if (!feed.theirs.stuck) return null;
    return (
      <Tappable onPress={feed.theirs.loadMore} pressedOpacity={0.6} accessibilityRole="button" className="min-h-11 flex-row flex-wrap items-center gap-x-2 px-4 py-3">
        <Caption>Couldn’t load older ones from friends.</Caption>
        <Caption className="font-medium text-primary-text">Try again</Caption>
      </Tappable>
    );
  }
  if (feed.theirs.loading) return feed.view === 'following' ? <CardOutline /> : null;
  if (feed.theirs.failed) {
    return (
      <View className="px-4 pt-6">
        <ErrorState title="Couldn’t load your friends’ workouts" description="Check your connection and try again." onRetry={() => void feed.theirs.refresh()} />
      </View>
    );
  }
  return feed.view === 'following' ? <Caption className="px-4 py-6">Nothing yet. Workouts show here when they finish one.</Caption> : null;
}

/** The outline of a real card, so nothing jumps when it arrives. */
function CardOutline() {
  return (
    <View className="bg-card p-4" accessibilityLabel="Loading">
      <View className="flex-row items-center gap-3">
        <Skeleton className="h-10 w-10 rounded-full" />
        <View className="gap-2">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-2.5 w-14" />
        </View>
      </View>
      <Skeleton className="mt-5 h-5 w-32" />
      <View className="mt-5 flex-row gap-12">
        <Skeleton className="h-8 w-16" />
        <Skeleton className="h-8 w-16" />
        <Skeleton className="h-8 w-16" />
      </View>
      <Skeleton className="mt-6 h-3 w-full" />
      <Skeleton className="mt-4 h-3 w-full" />
    </View>
  );
}
