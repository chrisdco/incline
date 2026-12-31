import { useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { useAppAuth } from '@/auth/use-app-auth';
import { commentRows, COMMENTS_SHOWN, parseCommentPage, type Comment, type WaitingComment } from '@/contracts/social/comments';
import type { ReportReason } from '@/contracts/social/people';
import { sendFriends } from '@/lib/friends-outbox';
import { patchCards, rpc, SOCIAL_KEY, useSocialQuery } from '@/lib/social';
import { newUuid } from '@/lib/uuid';
import { useFriends } from '@/store/friends-store';

const NONE: WaitingComment[] = [];

/** Everything written under one workout, with what I wrote that the server doesn't have yet. */
export function useComments(workout: string | null) {
  const { userId } = useAppAuth();
  const query = useSocialQuery(['comments', workout], async (call) => {
    const page = parseCommentPage(await call('comments_list', { p_workout: workout }));
    // The number under the card is what is really here.
    if (page && userId && workout && page.items.length < COMMENTS_SHOWN) patchCards(userId, workout, (w) => ({ ...w, comments: page.open ? page.items.length : null }));
    return page;
  }, workout != null);
  const all = useFriends((s) => (s.userId === userId ? s.waiting : NONE));
  const page = query.data;
  const rows = useMemo(() => commentRows(page?.items ?? [], all.filter((c) => c.workout === workout)), [page, all, workout]);
  return { query, page, rows };
}

/** Comments the server refused, so Home can say so: the page they were written on may be long closed. */
export function useRefusedComment(): WaitingComment | undefined {
  const { userId } = useAppAuth();
  return useFriends((s) => (s.userId === userId ? s.waiting.find((c) => c.refused) : undefined));
}

export function useCommentActions(workout: string | null) {
  const { userId, getToken } = useAppAuth();
  const queryClient = useQueryClient();
  const call = (fn: string, args: Record<string, unknown>) => rpc(getToken, fn, args);
  const send = () => {
    // Offline is fine: it says "Waiting to send" and goes with the next sync.
    if (userId) sendFriends(userId, call).catch(() => null);
  };
  /** false: offline or refused, nothing changed. */
  const change = async (fn: string, args: Record<string, unknown>): Promise<boolean> => {
    const ok = (await call(fn, args).catch(() => null)) === true;
    if (ok) await queryClient.invalidateQueries({ queryKey: SOCIAL_KEY }).catch(() => null);
    return ok;
  };
  return {
    write: (text: string, to: Pick<Comment, 'id' | 'thread'> | null) => {
      if (!userId || !workout) return;
      useFriends.getState().say(userId, { id: newUuid(), workout, to: to?.id ?? null, thread: to ? to.thread ?? to.id : null, text: text.trim(), at: Date.now() });
      send();
    },
    retry: (id: string) => {
      useFriends.getState().refuse(id, null);
      send();
    },
    /** One the server never took. */
    forget: (id: string) => useFriends.getState().said(id),
    remove: async (id: string) => {
      const ok = await change('comments_delete', { p_id: id });
      // Its answer may have been lost on the way here: then it still waits, hidden behind the server's copy.
      if (ok) useFriends.getState().said(id);
      return ok;
    },
    report: (id: string, reason: ReportReason, note: string) => change('comments_report', { p_id: id, p_reason: reason, p_note: note }),
    /** For this workout, or with null for all of mine. */
    turn: (on: boolean) => change('comments_set', { p_workout: workout, p_on: on }),
  };
}
