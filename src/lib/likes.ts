import type { SupabaseClient } from '@supabase/supabase-js';
import { keepPreviousData } from '@tanstack/react-query';

import { useAppAuth } from '@/auth/use-app-auth';
import { parseMyLikes, withMyLike } from '@/contracts/social/feed';
import { parsePeople, type SharedWorkout } from '@/contracts/social/people';
import { useToast } from '@/components/ui/toast';
import { queryClient } from '@/lib/query-client';
import { feedKey, rpc, SOCIAL_KEY, useSocialQuery, type Pages, type Rpc } from '@/lib/social';
import { useFriends } from '@/store/friends-store';

/**
 * Likes (docs/decisions/FRIENDS.md). A tap shows at once and waits in the
 * friends store until the server has it: right away with a connection,
 * otherwise with the next sync. What is sent is the state wanted, so sending
 * twice or late still ends right.
 */
let sending: Promise<'limit' | null> | null = null;

/** One at a time, oldest first; a tap made meanwhile is picked up by the same run. */
export function sendLikes(userId: string, call: Rpc): Promise<'limit' | null> {
  sending ??= drain(userId, call).finally(() => {
    sending = null;
  });
  return sending;
}

async function drain(userId: string, call: Rpc): Promise<'limit' | null> {
  let limit: 'limit' | null = null;
  for (;;) {
    const { likes, userId: owner, wipes } = useFriends.getState();
    const [id, on] = Object.entries(likes)[0] ?? [];
    if (!id || on === undefined || owner !== userId) return limit;
    // Offline throws: everything keeps waiting.
    const answer = await call('social_like', { p_id: id, p_on: on });
    if (useFriends.getState().wipes !== wipes) return limit;
    if (answer === 'limit') limit = 'limit';
    const ok = answer === 'ok';
    if (ok) {
      const patch = (w: SharedWorkout) => (w.id === id ? withMyLike(w, on) : w);
      for (const queryKey of [feedKey(userId), [...SOCIAL_KEY, userId, 'workouts']]) {
        queryClient.setQueriesData<Pages>({ queryKey }, (old) => old && { ...old, pages: old.pages.map((p) => ({ ...p, items: p.items.map(patch) })) });
      }
      queryClient.setQueryData<SharedWorkout | null>([...SOCIAL_KEY, userId, 'workout', id], (old) => old && patch(old));
    }
    useFriends.getState().liked(id, on, ok);
  }
}

/** With the sync, for whatever was tapped offline. */
export function sendWaitingLikes(client: SupabaseClient, userId: string): Promise<unknown> {
  return sendLikes(userId, async (fn, args) => {
    const { data, error } = await client.rpc(fn, args);
    if (error) throw new Error('failed');
    return data;
  });
}

/** What to show, and the tap. */
export function useLike(workout: SharedWorkout) {
  const { userId, getToken } = useAppAuth();
  const { toast } = useToast();
  const mine = useFriends((s) => (s.userId === userId ? s.likes[workout.id] : undefined));
  const shown = withMyLike(workout, mine);
  return {
    liked: shown.liked,
    likes: shown.likes,
    toggle: () => {
      if (!userId) return;
      useFriends.getState().like(userId, workout.id, !shown.liked);
      sendLikes(userId, (fn, args) => rpc(getToken, fn, args))
        .then((r) => {
          if (r) toast({ title: 'That’s a lot of likes for one day', description: 'You can go on tomorrow.' });
        })
        .catch(() => null);
    },
  };
}

/** Likes on my own workouts, for cards drawn from the phone's own data. */
export function useMyLikes(ids: readonly string[], enabled: boolean, onScreen = true): Record<string, number> {
  const query = useSocialQuery(['my-likes', ids], async (call) => parseMyLikes(await call('social_my_likes', { p_ids: ids })), enabled && ids.length > 0, onScreen, keepPreviousData);
  return enabled ? (query.data ?? NONE) : NONE;
}
const NONE: Record<string, number> = {};

export function useLikers(id: string, open: boolean) {
  return useSocialQuery(['likers', id], async (call) => parsePeople(await call('social_likers', { p_id: id })), open);
}
