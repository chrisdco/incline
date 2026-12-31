import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { STORAGE_KEYS } from '@/constants/config';
import { kvStorage } from '@/db/kv';

/**
 * Text typed but not sent: a message, or a comment under a workout. Kept on
 * the phone, so leaving the screen or closing the app doesn't lose it; wiped
 * with the account's data.
 */
type Drafts = { drafts: Record<string, string>; set: (key: string, text: string) => void; clear: () => void };
export const useMessageDrafts = create<Drafts>()(
  persist(
    (set) => ({
      drafts: {},
      set: (key, text) =>
        set((s) => {
          const { [key]: _, ...rest } = s.drafts;
          return { drafts: text ? { ...rest, [key]: text } : rest };
        }),
      clear: () => set({ drafts: {} }),
    }),
    { name: STORAGE_KEYS.drafts, storage: createJSONStorage(() => kvStorage), partialize: (s) => ({ drafts: s.drafts }) },
  ),
);

export function useDraft(key: string): [string, (text: string) => void] {
  const text = useMessageDrafts((s) => s.drafts[key] ?? '');
  const set = useMessageDrafts((s) => s.set);
  return [text, (next) => set(key, next)];
}
