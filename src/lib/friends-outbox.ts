import type { SupabaseClient } from '@supabase/supabase-js';

import { commentRefusal, type CommentPage, type WaitingComment } from '@/contracts/social/comments';
import { withMyLike } from '@/contracts/social/feed';
import { queryClient } from '@/lib/query-client';
import { commentsKey, patchCards, SOCIAL_KEY, type Rpc } from '@/lib/social';
import { useFriends } from '@/store/friends-store';

/**
 * What I did in Friends that the server doesn't have yet: comments, and hearts
 * under workouts and comments. It waits in the friends store and goes right
 * away with a connection, otherwise with the next sync. A like is sent as the
 * state wanted and a comment under an id made on the phone, so sending twice
 * or late still ends right.
 */
type Outcome = 'limit' | null;
let running: { key: string; done: Promise<Outcome> } | null = null;

const COMMENT = 'comment:';
/** Hearts of both kinds wait in one list. */
export const likeKey = (kind: 'workout' | 'comment', id: string) => (kind === 'comment' ? COMMENT + id : id);

/** One at a time per account; what is added meanwhile goes with the same run. */
export function sendFriends(userId: string, call: Rpc): Promise<Outcome> {
  const key = `${userId}:${useFriends.getState().wipes}`;
  if (running?.key === key) return running.done;
  const done = drain(userId, call).finally(() => {
    if (running?.done === done) running = null;
  });
  running = { key, done };
  return done;
}

const PATIENCE_MS = 20_000;
/** A request that never answers must not hold back everything after it. */
function soon(answer: unknown): Promise<unknown> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise((_, no) => {
    timer = setTimeout(() => no(new Error('timeout')), PATIENCE_MS);
  });
  return Promise.race([answer, late]).finally(() => clearTimeout(timer));
}

async function drain(userId: string, call: Rpc): Promise<Outcome> {
  const { wipes } = useFriends.getState();
  const mine = () => {
    const s = useFriends.getState();
    return s.userId === userId && s.wipes === wipes ? s : null;
  };
  for (;;) {
    // Offline throws: everything keeps waiting. One kind failing doesn't hold back the other.
    const [comments, likes] = [await settle(sendComments(userId, call, mine)), await settle(sendLikes(userId, call, mine))];
    if ('error' in comments) throw comments.error;
    if ('error' in likes) throw likes.error;
    // Written while the hearts were on their way.
    if (!mine()?.waiting.some((c) => !c.refused)) return likes.value;
  }
}
const settle = <T,>(work: Promise<T>): Promise<{ value: T } | { error: unknown }> => work.then((value) => ({ value }), (error: unknown) => ({ error }));

type Mine = () => ReturnType<typeof useFriends.getState> | null;

async function sendComments(userId: string, call: Rpc, mine: Mine): Promise<void> {
  for (;;) {
    const next = mine()?.waiting.find((c) => !c.refused);
    if (!next) return;
    const answer = await soon(call('comments_add', { p_id: next.id, p_workout: next.workout, p_text: next.text, p_to: next.to }));
    const s = mine();
    if (!s) return;
    const why = commentRefusal(answer);
    if (why) {
      s.refuse(next.id, why);
      continue;
    }
    // Taken before, and its answer never came: it may be counted already, or deleted since, so only the server knows.
    if (answer === 'had') void queryClient.invalidateQueries({ queryKey: [...SOCIAL_KEY, userId] });
    else showSent(userId, next, s.me?.handle ?? '');
    s.said(next.id);
  }
}

/** In the list before it stops waiting, so it never blinks away in between. */
function showSent(userId: string, c: WaitingComment, handle: string) {
  const key = commentsKey(userId, c.workout);
  queryClient.setQueryData<CommentPage | null>(key, (old) => {
    if (!old || old.items.some((x) => x.id === c.id)) return old;
    const threadAt = old.items.find((x) => x.id === c.thread)?.threadAt ?? old.items.find((x) => x.thread === c.thread)?.threadAt;
    const at = Date.now();
    return { ...old, items: [...old.items, { id: c.id, thread: c.thread, threadAt: (c.thread && threadAt) || at, handle, name: '', mine: true, text: c.text, at, likes: 0, liked: false }] };
  });
  patchCards(userId, c.workout, (w) => (w.comments == null ? w : { ...w, comments: w.comments + 1 }));
  // The server's own order and time, and what others wrote meanwhile.
  void queryClient.invalidateQueries({ queryKey: key });
  void queryClient.invalidateQueries({ queryKey: [...SOCIAL_KEY, userId, 'my-counts'] });
}

async function sendLikes(userId: string, call: Rpc, mine: Mine): Promise<Outcome> {
  const full = new Set<string>();
  for (;;) {
    const [key, on] = Object.entries(mine()?.likes ?? {}).find(([k]) => !full.has(k)) ?? [];
    if (!key || on === undefined) return full.size ? 'limit' : null;
    const comment = key.startsWith(COMMENT);
    const id = comment ? key.slice(COMMENT.length) : key;
    const answer = await soon(call(comment ? 'comments_like' : 'social_like', { p_id: id, p_on: on }));
    const s = mine();
    if (!s) return null;
    // Enough for one day: it stays, and goes when there is room again.
    if (answer === 'limit') {
      full.add(key);
      continue;
    }
    if (answer === 'ok' && comment) patchComment(userId, id, on);
    if (answer === 'ok' && !comment) patchCards(userId, id, (w) => withMyLike(w, on));
    s.liked(key, on);
  }
}

function patchComment(userId: string, id: string, on: boolean) {
  for (const query of queryClient.getQueryCache().findAll({ queryKey: commentsKey(userId) })) {
    const page = query.state.data as CommentPage | null | undefined;
    if (!page?.items.some((c) => c.id === id)) continue;
    query.setState({ data: { ...page, items: page.items.map((c) => (c.id === id ? withMyLike(c, on) : c)) } });
    if (query.state.fetchStatus === 'fetching') void queryClient.invalidateQueries({ queryKey: query.queryKey, exact: true });
  }
}

/** With the sync, for whatever was done offline. */
export function sendWaitingFriends(client: SupabaseClient, userId: string): Promise<unknown> {
  return sendFriends(userId, async (fn, args) => {
    const { data, error } = await client.rpc(fn, args);
    if (error) throw new Error('failed');
    return data;
  });
}
