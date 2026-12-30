import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { STORAGE_KEYS } from '@/constants/config';
import { isFeedView, type FeedView } from '@/contracts/social/feed';
import type { SharedWorkout, SocialMe } from '@/contracts/social/people';
import { kvStorage } from '@/db/kv';

/**
 * What the phone remembers of Friends between visits: whether it is on, the
 * newest cards, and which list Home showed. Tied to one account and wiped with
 * its data. Never what decides who sees what.
 */
interface FriendsState {
  userId: string | null;
  me: SocialMe | null;
  feed: SharedWorkout[];
  feedAt: number | null;
  view: FeedView;
  /** Goes up with every wipe: an answer asked for before one is thrown away. */
  wipes: number;
  save: (userId: string, wipes: number, part: { me: SocialMe } | { feed: SharedWorkout[] }) => void;
  setView: (view: FeedView) => void;
  /** Unfollowed or blocked: their cards go now, not at the next refresh. */
  drop: (handle: string) => void;
  clear: () => void;
}

const EMPTY = { userId: null, me: null, feed: [], feedAt: null, view: 'all' as FeedView };

export const useFriends = create<FriendsState>()(
  persist(
    (set) => ({
      ...EMPTY,
      wipes: 0,
      save: (userId, wipes, part) =>
        set((s) => {
          if (s.wipes !== wipes) return s;
          const mine = s.userId === userId ? s : EMPTY;
          return { userId, me: mine.me, feed: mine.feed, feedAt: mine.feedAt, ...part, ...('feed' in part ? { feedAt: Date.now() } : null) };
        }),
      setView: (view) => set({ view }),
      drop: (handle) => set((s) => ({ feed: s.feed.filter((w) => w.handle !== handle) })),
      clear: () => set((s) => ({ ...EMPTY, wipes: s.wipes + 1 })),
    }),
    {
      name: STORAGE_KEYS.friends,
      storage: createJSONStorage(() => kvStorage),
      partialize: (s) => ({ userId: s.userId, me: s.me, feed: s.feed, feedAt: s.feedAt, view: s.view }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<FriendsState>;
        return { ...current, ...p, feed: Array.isArray(p.feed) ? p.feed : [], view: isFeedView(p.view) ? p.view : 'all' };
      },
    },
  ),
);
