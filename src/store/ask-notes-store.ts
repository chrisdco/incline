import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { AskNote } from '@/contracts/coaching/ask-notes';
import { kvStorage } from '@/db/kv';

const KEEP = 30;

/**
 * Ask notes (contracts/coaching/ask-notes.ts): which were shown, persisted to
 * the SQLite kv table so the one-a-day cap and cooldowns survive restarts,
 * plus the note on screen right now (not persisted). Device-local.
 */
type State = {
  shown: { id: string; at: number }[];
  /** The note picked for this visit to Home, until shown and put away. */
  current: AskNote | null;
  offer: (note: AskNote | null) => void;
  /** It appeared: counts toward the daily cap and cooldown. */
  markShown: (id: string, at: number) => void;
  putAway: () => void;
};

export const useAskNotes = create<State>()(
  persist(
    (set) => ({
      shown: [],
      current: null,
      offer: (note) => set((s) => (s.current?.id === note?.id ? s : { current: note })),
      markShown: (id, at) =>
        set((s) => (s.shown.some((x) => x.id === id && x.at === at) ? s : { shown: [...s.shown, { id, at }].slice(-KEEP) })),
      putAway: () => set({ current: null }),
    }),
    {
      name: 'ask-notes',
      storage: createJSONStorage(() => kvStorage),
      partialize: (s) => ({ shown: s.shown }),
    },
  ),
);
