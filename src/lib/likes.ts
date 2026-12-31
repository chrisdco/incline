import { keepPreviousData } from '@tanstack/react-query';

import { useAppAuth } from '@/auth/use-app-auth';
import { useToast } from '@/components/ui/toast';
import { parseMyCounts, withMyLike, type Counts, type Likes } from '@/contracts/social/feed';
import { parsePeople } from '@/contracts/social/people';
import { likeKey, sendFriends } from '@/lib/friends-outbox';
import { rpc, useSocialQuery } from '@/lib/social';
import { useFriends } from '@/store/friends-store';

/** What to show under a workout or a comment, and the tap: at once on the phone, then on the server (friends-outbox.ts). */
export function useLike(kind: 'workout' | 'comment', item: Likes & { id: string }) {
  const { userId, getToken } = useAppAuth();
  const { toast } = useToast();
  const key = likeKey(kind, item.id);
  const shown = withMyLike<Likes>(item, useFriends((s) => (s.userId === userId ? s.likes[key] : undefined)));
  return {
    liked: shown.liked,
    likes: shown.likes,
    toggle: () => {
      if (!userId) return;
      useFriends.getState().like(userId, key, !shown.liked);
      sendFriends(userId, (fn, args) => rpc(getToken, fn, args))
        .then((r) => {
          if (r) toast({ title: 'That’s a lot of likes for one day', description: 'The last ones are sent tomorrow.' });
        })
        .catch(() => null);
    },
  };
}

const NONE: Record<string, Counts> = {};
/** Likes and comments on my own workouts, for cards drawn from the phone's own data. */
export function useMyCounts(ids: readonly string[], enabled: boolean, onScreen = true) {
  const asked = enabled && ids.length > 0;
  const query = useSocialQuery(['my-counts', ids], async (call) => parseMyCounts(await call('social_my_counts', { p_ids: ids })), asked, onScreen, keepPreviousData);
  return { counts: enabled ? (query.data ?? NONE) : NONE, refresh: () => (asked ? query.refetch() : Promise.resolve()) };
}

export function useLikers(id: string, open: boolean) {
  return useSocialQuery(['likers', id], async (call) => parsePeople(await call('social_likers', { p_id: id })), open);
}
