import { create } from 'zustand';

/** Text typed but not sent, kept while the app is open so leaving a screen doesn't lose it. */
type Drafts = { drafts: Record<string, string>; set: (key: string, text: string) => void; clear: () => void };
export const useMessageDrafts = create<Drafts>((set) => ({
  drafts: {},
  set: (key, text) => set((s) => ({ drafts: { ...s.drafts, [key]: text } })),
  clear: () => set({ drafts: {} }),
}));

export function useDraft(key: string): [string, (text: string) => void] {
  const text = useMessageDrafts((s) => s.drafts[key] ?? '');
  const set = useMessageDrafts((s) => s.set);
  return [text, (next) => set(key, next)];
}
