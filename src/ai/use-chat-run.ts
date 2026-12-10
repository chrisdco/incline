import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

import type { ChatMessageRecord, ContextPart } from '@/contracts/ai/chat';
import type { GetToken } from '@/sync/supabase-auth';

import type { AskImage } from './ask-image';
import { IDLE_RUN, startChatRun, stopChatRun, useChatRuns, viewThread } from './chat-runs';

export type { ChatRunState } from './chat-runs';

/**
 * The in-flight answer of one Ask thread, read from the app-wide run store
 * (chat-runs.ts). Leaving the screen doesn't cancel it; coming back picks up
 * the live answer. Saved messages render from TanStack Query.
 */
export function useChatRun(opts: {
  threadUuid: string;
  messages: readonly ChatMessageRecord[];
  getToken: GetToken;
  userId: string | null | undefined;
  /** Temporary chat: memory is neither read nor saved (AI-CHAT §5). */
  memoryOff?: boolean;
}) {
  const { threadUuid } = opts;
  const state = useChatRuns((s) => s.runs[threadUuid] ?? IDLE_RUN);
  const latest = useRef(opts);
  useLayoutEffect(() => {
    latest.current = opts;
  });

  useEffect(() => viewThread(threadUuid), [threadUuid]);

  const stop = useCallback(() => stopChatRun(threadUuid), [threadUuid]);

  const send = useCallback((raw: string, about: ContextPart | null = null, image: AskImage | null = null) => {
    const text = raw.trim();
    if (!text && !image) return;
    startChatRun(latest.current, text, about, image);
  }, []);

  return { ...state, send, stop };
}
