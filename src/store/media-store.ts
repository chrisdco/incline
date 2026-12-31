import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { STORAGE_KEYS } from '@/constants/config';
import type { MediaKind, MyMedia } from '@/contracts/social/media';
import { kvStorage } from '@/db/kv';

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
  here: Partial<Record<MediaKind, { uri: string; id: string }>>;
  /** A file to put online, or null to take it off. */
  wanted: Partial<Record<MediaKind, string | null>>;
  /** Photos picked before they could go online were looked at once. */
  adopted: boolean;
  wipes: number;
  want: (userId: string, kind: MediaKind, uri: string | null) => void;
  answered: (userId: string, online: MyMedia) => void;
  adopt: () => void;
  /** `uri` is online as `id` (null: taken off). A newer pick stays wanted. */
  done: (kind: MediaKind, uri: string | null, id: string | null) => void;
  forget: (kind: MediaKind, uri: string | null) => void;
  clear: () => void;
}

const EMPTY = { userId: null, online: null, askedAt: 0, here: {}, wanted: {}, adopted: false } satisfies Partial<MediaState>;
const without = <T,>(all: Partial<Record<MediaKind, T>>, kind: MediaKind) => {
  const { [kind]: _, ...rest } = all;
  return rest as Partial<Record<MediaKind, T>>;
};

export const useMedia = create<MediaState>()(
  persist(
    (set) => ({
      ...EMPTY,
      wipes: 0,
      want: (userId, kind, uri) => set((s) => ({ ...(s.userId === userId ? null : EMPTY), userId, wanted: { ...(s.userId === userId ? s.wanted : null), [kind]: uri } })),
      answered: (userId, online) => set((s) => ({ ...(s.userId === userId ? null : EMPTY), userId, online, askedAt: Date.now() })),
      adopt: () => set({ adopted: true }),
      done: (kind, uri, id) =>
        set((s) => ({
          online: { avatar: null, banner: null, ...s.online, [kind]: id },
          here: uri && id ? { ...s.here, [kind]: { uri, id } } : without(s.here, kind),
          wanted: s.wanted[kind] === uri ? without(s.wanted, kind) : s.wanted,
        })),
      forget: (kind, uri) => set((s) => (s.wanted[kind] === uri ? { wanted: without(s.wanted, kind) } : s)),
      clear: () => set((s) => ({ ...EMPTY, wipes: s.wipes + 1 })),
    }),
    {
      name: STORAGE_KEYS.media,
      storage: createJSONStorage(() => kvStorage),
      partialize: (s) => ({ userId: s.userId, online: s.online, askedAt: s.askedAt, here: s.here, wanted: s.wanted, adopted: s.adopted }),
    },
  ),
);
