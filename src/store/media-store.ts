import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { STORAGE_KEYS } from '@/constants/config';
import type { MediaKind, MyMedia } from '@/contracts/social/media';
import { kvStorage } from '@/db/kv';

type PerKind<T> = Partial<Record<MediaKind, T>>;
/** A file to put online under `id`, or nulls to take the one there off. The id stays for every try, so a try can't leave a second file behind. */
export interface Pick {
  uri: string | null;
  id: string | null;
  /** The phone can't read this file: another try won't help, another photo will. */
  broken?: boolean;
}

/**
 * My photo and banner between this phone and the server. What I picked waits
 * in `wanted` until it is online; only the last pick of each counts. Tied to
 * one account and wiped with its data.
 */
interface MediaState {
  userId: string | null;
  /** What the server has; null: never asked. */
  online: MyMedia | null;
  askedAt: number;
  /** The file on this phone that went online under `id`, so it needn't be loaded again. */
  here: PerKind<{ uri: string; id: string }>;
  /** On this phone from before photos went online, while others can already see me: only shown to them when I say so. */
  onlyHere: PerKind<string>;
  wanted: PerKind<Pick>;
  wipes: number;
  want: (userId: string, kind: MediaKind, uri: string | null, id: string | null) => void;
  answered: (userId: string, online: MyMedia, onlyHere: PerKind<string>) => void;
  /** The pick is online, or taken off. A newer one stays wanted. */
  done: (kind: MediaKind, pick: Pick) => void;
  forget: (kind: MediaKind, pick: Pick) => void;
  spoil: (kind: MediaKind, pick: Pick) => void;
  clear: () => void;
}

const EMPTY = { userId: null, online: null, askedAt: 0, here: {}, onlyHere: {}, wanted: {} } satisfies Partial<MediaState>;
const without = <T,>(all: PerKind<T>, kind: MediaKind) => {
  const { [kind]: _, ...rest } = all;
  return rest as PerKind<T>;
};
const still = (s: MediaState, kind: MediaKind, pick: Pick) => s.wanted[kind]?.id === pick.id && s.wanted[kind]?.uri === pick.uri;

export const useMedia = create<MediaState>()(
  persist(
    (set) => ({
      ...EMPTY,
      wipes: 0,
      want: (userId, kind, uri, id) =>
        set((s) => {
          const same = s.userId === userId;
          return { ...(same ? null : EMPTY), userId, wanted: { ...(same ? s.wanted : null), [kind]: { uri, id } }, onlyHere: same ? without(s.onlyHere, kind) : {} };
        }),
      answered: (userId, online, onlyHere) => set((s) => ({ ...(s.userId === userId ? null : EMPTY), userId, online, onlyHere, askedAt: Date.now() })),
      done: (kind, pick) =>
        set((s) => ({
          online: { avatar: null, banner: null, ...s.online, [kind]: pick.id },
          here: pick.uri && pick.id ? { ...s.here, [kind]: { uri: pick.uri, id: pick.id } } : without(s.here, kind),
          wanted: still(s, kind, pick) ? without(s.wanted, kind) : s.wanted,
        })),
      forget: (kind, pick) => set((s) => (still(s, kind, pick) ? { wanted: without(s.wanted, kind) } : s)),
      spoil: (kind, pick) => set((s) => (still(s, kind, pick) ? { wanted: { ...s.wanted, [kind]: { ...pick, broken: true } } } : s)),
      clear: () => set((s) => ({ ...EMPTY, wipes: s.wipes + 1 })),
    }),
    {
      name: STORAGE_KEYS.media,
      storage: createJSONStorage(() => kvStorage),
      partialize: (s) => ({ userId: s.userId, online: s.online, askedAt: s.askedAt, here: s.here, onlyHere: s.onlyHere, wanted: s.wanted }),
    },
  ),
);

/** Still to be sent. One that can't be read isn't waiting for anything. */
export const mediaWaiting = (wanted: MediaState['wanted']) => Object.values(wanted).filter((p) => p && !p.broken).length;
