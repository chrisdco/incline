import { create } from 'zustand';

import type { ChatPart, ContextPart } from '@/contracts/ai/chat';

import type { AskImage } from './ask-image';
import { executeChatTurn, type ChatTurnInput } from './chat-session';

/**
 * Ask answers in flight, app-wide. A run outlives its screen: leaving Ask
 * mid-answer no longer cancels it (executeChatTurn saves the reply itself),
 * and the Ask button shows Tilt thinking until it's done, then "ready"
 * until you open that thread (ASK-UI.md, "Where Ask sits").
 *
 * UI/session state only. Saved messages stay in SQLite + TanStack Query;
 * this holds the question being answered and the streamed parts.
 */
export interface ChatRunState {
  /** The question being answered (shown before it's saved). */
  pendingUser: string | null;
  /** What the pending question is about, if attached. */
  pendingAbout: ContextPart | null;
  /** The photo sent with the pending question. */
  pendingImage: AskImage | null;
  /** The answer so far. */
  parts: ChatPart[];
  running: boolean;
}

export const IDLE_RUN: ChatRunState = { pendingUser: null, pendingAbout: null, pendingImage: null, parts: [], running: false };

type Store = {
  runs: Record<string, ChatRunState>;
  /** Screens showing each thread right now (a thread can be stacked twice). */
  viewing: Record<string, number>;
  /** A thread whose answer finished while nobody was looking at it. */
  ready: string | null;
};

export const useChatRuns = create<Store>(() => ({ runs: {}, viewing: {}, ready: null }));

const FLUSH_MS = 50;
const controllers = new Map<string, AbortController>();

export type StartRunInput = Omit<ChatTurnInput, 'text' | 'about' | 'image' | 'signal' | 'onParts'>;

/** Start answering in a thread. No-op while that thread already has a run. */
export function startChatRun(base: StartRunInput, text: string, about: ContextPart | null, image: AskImage | null): void {
  const { threadUuid } = base;
  if (controllers.has(threadUuid)) return;
  const ac = new AbortController();
  controllers.set(threadUuid, ac);

  let latest: ChatPart[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  const put = (run: ChatRunState) => useChatRuns.setState((s) => ({ runs: { ...s.runs, [threadUuid]: run } }));
  put({ pendingUser: text, pendingAbout: about, pendingImage: image, parts: [], running: true });
  const flush = () => {
    timer = null;
    const run = useChatRuns.getState().runs[threadUuid];
    if (run) put({ ...run, parts: latest });
  };

  void executeChatTurn({
    ...base,
    text,
    about,
    image,
    signal: ac.signal,
    onParts: (parts) => {
      latest = parts;
      if (!timer) timer = setTimeout(flush, FLUSH_MS);
    },
  }).finally(() => {
    if (timer) clearTimeout(timer);
    controllers.delete(threadUuid);
    useChatRuns.setState((s) => {
      const { [threadUuid]: _done, ...runs } = s.runs;
      const unseen = !s.viewing[threadUuid] && !ac.signal.aborted;
      return { runs, ready: unseen ? threadUuid : s.ready };
    });
  });
}

export function stopChatRun(threadUuid: string): void {
  controllers.get(threadUuid)?.abort();
}

/** The phone's data is being wiped (sign-out, another account): stop every answer and forget what was waiting. */
export function stopAllChatRuns(): void {
  for (const ac of controllers.values()) ac.abort();
  useChatRuns.setState({ runs: {}, ready: null });
}

/** A screen started showing a thread: count it, and its answer is no longer unseen. */
export function viewThread(threadUuid: string): () => void {
  useChatRuns.setState((s) => ({
    viewing: { ...s.viewing, [threadUuid]: (s.viewing[threadUuid] ?? 0) + 1 },
    ready: s.ready === threadUuid ? null : s.ready,
  }));
  return () =>
    useChatRuns.setState((s) => {
      const n = (s.viewing[threadUuid] ?? 1) - 1;
      const { [threadUuid]: _gone, ...rest } = s.viewing;
      return { viewing: n > 0 ? { ...rest, [threadUuid]: n } : rest };
    });
}

export type AskActivity = 'idle' | 'thinking' | 'ready';

/** What the Ask button shows: Tilt thinking, Tilt with an answer waiting, or the plain mark. */
export function askActivityOf(s: Store): AskActivity {
  for (const id in s.runs) if (s.runs[id]?.running) return 'thinking';
  return s.ready ? 'ready' : 'idle';
}

/** Where the Ask button goes: straight to a waiting answer, else Ask's home. */
export function readyThread(): string | null {
  return useChatRuns.getState().ready;
}
