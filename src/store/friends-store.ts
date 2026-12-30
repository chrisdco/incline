import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { STORAGE_KEYS } from '@/constants/config';
import { isFeedView, withMyLike, type FeedView } from '@/contracts/social/feed';
import type { SharedWorkout, SocialMe } from '@/contracts/social/people';
import { kvStorage } from '@/db/kv';

/**
 * What the phone remembers of Friends between visits: whether it is on, the
 * newest cards, likes still to send, and which list Home showed. Tied to one account and wiped with
 * its data. Never what decides who sees what.
 */
interface FriendsState {
  userId: string | null;
  me: SocialMe | null;
  feed: SharedWorkout[];
  feedAt: number | null;
  view: FeedView;
  /** My taps on a heart the server hasn't confirmed, by workout: only the last state of each. */
  likes: Record<string, boolean>;
  /** Goes up with every wipe: an answer asked for before one is thrown away. */
  wipes: number;
  save: (userId: string, wipes: number, part: { me: SocialMe } | { feed: SharedWorkout[] }) => void;
  setView: (view: FeedView) => void;
  like: (userId: string, id: string, on: boolean) => void;
  /** The server has `on` now. A newer tap stays waiting. */
  liked: (id: string, on: boolean, known: boolean) => void;
  /** Unfollowed or blocked: their cards go now, not at the next refresh. */
  drop: (handle: string) => void;
  clear: () => void;
}

const EMPTY = { userId: null, me: null, feed: [], feedAt: null, view: 'all' as FeedView, likes: {} as Record<string, boolean> };

export const useFriends = create<FriendsState>()(
  persist(
    (set) => ({
      ...EMPTY,
      wipes: 0,
      save: (userId, wipes, part) =>
        set((s) => {
          if (s.wipes !== wipes) return s;
          const mine = s.userId === userId ? s : EMPTY;
          return { userId, me: mine.me, feed: mine.feed, feedAt: mine.feedAt, likes: mine.likes, ...part, ...('feed' in part ? { feedAt: Date.now() } : null) };
        }),
      setView: (view) => set({ view }),
      like: (userId, id, on) => set((s) => ({ ...(s.userId === userId ? null : { ...EMPTY, userId }), likes: { ...(s.userId === userId ? s.likes : null), [id]: on } })),
      liked: (id, on, known) =>
        set((s) => {
          const { [id]: waiting, ...rest } = s.likes;
          return { likes: waiting === on ? rest : s.likes, feed: known ? s.feed.map((w) => (w.id === id ? withMyLike(w, on) : w)) : s.feed };
        }),
      drop: (handle) => set((s) => ({ feed: s.feed.filter((w) => w.handle !== handle) })),
      clear: () => set((s) => ({ ...EMPTY, wipes: s.wipes + 1 })),
    }),
    {
      name: STORAGE_KEYS.friends,
      storage: createJSONStorage(() => kvStorage),
      partialize: (s) => ({ userId: s.userId, me: s.me, feed: s.feed, feedAt: s.feedAt, view: s.view, likes: s.likes }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<FriendsState>;
        return { ...current, ...p, feed: Array.isArray(p.feed) ? p.feed : [], view: isFeedView(p.view) ? p.view : 'all', likes: p.likes ?? {} };
      },
    },
  ),
);
