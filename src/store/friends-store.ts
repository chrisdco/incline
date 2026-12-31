import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { STORAGE_KEYS } from '@/constants/config';
import type { CommentRefusal, WaitingComment } from '@/contracts/social/comments';
import { isFeedView, type FeedView } from '@/contracts/social/feed';
import type { SharedWorkout, SocialMe } from '@/contracts/social/people';
import type { Credit } from '@/contracts/social/save';
import { kvStorage } from '@/db/kv';

/**
 * What the phone remembers of Friends between visits: whether it is on, the
 * newest cards, likes and comments still to send, whose workouts I saved, and which list Home showed. Tied to one account and wiped with
 * its data. Never what decides who sees what.
 */
interface FriendsState {
  userId: string | null;
  me: SocialMe | null;
  feed: SharedWorkout[];
  feedAt: number | null;
  view: FeedView;
  /** My taps on a heart the server hasn't confirmed, by workout or comment (`likeKey`): only the last state of each. */
  likes: Record<string, boolean>;
  /** Comments the server doesn't have, oldest first. A refused one stays until I retry or remove it. */
  waiting: WaitingComment[];
  /** I have written one before, so I know who reads them. */
  wrote: boolean;
  /** Who made the workouts my routines came from, by workout. The server's last answer: a name it leaves out is gone here too. */
  credits: Record<string, Credit>;
  /** Goes up with every wipe: an answer asked for before one is thrown away. */
  wipes: number;
  save: (userId: string, wipes: number, part: { me: SocialMe } | { feed: SharedWorkout[] } | { credits: Record<string, Credit> }) => void;
  /** Just saved: shown before the server is asked. */
  credit: (userId: string, id: string, by: Credit) => void;
  setView: (view: FeedView) => void;
  like: (userId: string, id: string, on: boolean) => void;
  /** The server answered `on`. A newer tap stays waiting. */
  liked: (id: string, on: boolean) => void;
  say: (userId: string, comment: WaitingComment) => void;
  /** The server took it, or I removed it. */
  said: (id: string) => void;
  /** null: try again. */
  refuse: (id: string, why: CommentRefusal | null) => void;
  patchCard: (id: string, patch: (w: SharedWorkout) => SharedWorkout) => void;
  /** Unfollowed or blocked: their cards go now, not at the next refresh. */
  drop: (handle: string) => void;
  clear: () => void;
}

const EMPTY = { userId: null, me: null, feed: [], feedAt: null, view: 'all' as FeedView, likes: {} as Record<string, boolean>, waiting: [] as WaitingComment[], wrote: false, credits: {} as Record<string, Credit> };

export const useFriends = create<FriendsState>()(
  persist(
    (set) => ({
      ...EMPTY,
      wipes: 0,
      save: (userId, wipes, part) =>
        set((s) => {
          if (s.wipes !== wipes) return s;
          const mine = s.userId === userId ? s : EMPTY;
          return { userId, me: mine.me, feed: mine.feed, feedAt: mine.feedAt, likes: mine.likes, waiting: mine.waiting, wrote: mine.wrote, credits: mine.credits, ...part, ...('feed' in part ? { feedAt: Date.now() } : null) };
        }),
      credit: (userId, id, by) => set((s) => ({ ...(s.userId === userId ? null : { ...EMPTY, userId }), credits: { ...(s.userId === userId ? s.credits : null), [id]: by } })),
      setView: (view) => set({ view }),
      like: (userId, id, on) => set((s) => ({ ...(s.userId === userId ? null : { ...EMPTY, userId }), likes: { ...(s.userId === userId ? s.likes : null), [id]: on } })),
      liked: (id, on) =>
        set((s) => {
          const { [id]: waiting, ...rest } = s.likes;
          return { likes: waiting === on ? rest : s.likes };
        }),
      say: (userId, comment) =>
        set((s) => ({ ...(s.userId === userId ? null : { ...EMPTY, userId }), waiting: [...(s.userId === userId ? s.waiting : []), comment], wrote: true })),
      said: (id) => set((s) => ({ waiting: s.waiting.filter((c) => c.id !== id) })),
      refuse: (id, why) => set((s) => ({ waiting: s.waiting.map((c) => (c.id === id ? { ...c, refused: why ?? undefined } : c)) })),
      patchCard: (id, patch) => set((s) => (s.feed.some((w) => w.id === id) ? { feed: s.feed.map((w) => (w.id === id ? patch(w) : w)) } : s)),
      drop: (handle) =>
        set((s) => ({ feed: s.feed.filter((w) => w.handle !== handle), credits: Object.fromEntries(Object.entries(s.credits).filter(([, by]) => by.handle !== handle)) })),
      clear: () => set((s) => ({ ...EMPTY, wipes: s.wipes + 1 })),
    }),
    {
      name: STORAGE_KEYS.friends,
      storage: createJSONStorage(() => kvStorage),
      partialize: (s) => ({ userId: s.userId, me: s.me, feed: s.feed, feedAt: s.feedAt, view: s.view, likes: s.likes, waiting: s.waiting, wrote: s.wrote, credits: s.credits }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<FriendsState>;
        return { ...current, ...p, feed: Array.isArray(p.feed) ? p.feed : [], view: isFeedView(p.view) ? p.view : 'all', likes: p.likes ?? {}, waiting: Array.isArray(p.waiting) ? p.waiting : [], wrote: p.wrote === true, credits: p.credits ?? {} };
      },
    },
  ),
);
