/**
 * Comments under workouts (docs/decisions/FRIENDS.md): the limits, the order
 * they are read in and the words around them. Who may read or write is the
 * server's (supabase/social-comments.sql).
 */
import { parsePhoto } from './media';

/** Mirrored in supabase/social-comments.sql. */
export const COMMENT_MAX = 500;
/** The newest this many are read; more than that under one workout is not a conversation any more. */
export const COMMENTS_SHOWN = 300;

export interface Comment {
  id: string;
  /** The first comment of the thread; null when this is that one. */
  thread: string | null;
  /** When the thread began (ms): it keeps its place when the first comment is gone. */
  threadAt: number;
  handle: string;
  name: string;
  photo?: string | null;
  mine: boolean;
  text: string;
  at: number;
  likes: number;
  liked: boolean;
}

export interface CommentPage {
  workout: string;
  /** Whose workout it is. */
  handle: string;
  person: string;
  mine: boolean;
  /** false: turned off, for this workout or for all (`allOff`). */
  open: boolean;
  allOff: boolean;
  items: Comment[];
}

/** Why the server did not take one. It stays on the phone, with its text, until I retry or remove it. */
export type CommentRefusal = 'gone' | 'off' | 'reply_gone' | 'limit' | 'invalid';
export const COMMENT_REFUSAL: Record<CommentRefusal, string> = {
  gone: 'Not sent. This workout isn’t shared with you any more.',
  off: 'Not sent. Comments are turned off here.',
  reply_gone: 'Not sent. The comment you answered is gone.',
  limit: 'Not sent. That’s a lot of comments in a short time. Try again later.',
  invalid: 'Not sent. Something was wrong with it.',
};
export function commentRefusal(answer: unknown): CommentRefusal | null {
  return answer === 'ok' || answer === 'had' ? null : typeof answer === 'string' && Object.hasOwn(COMMENT_REFUSAL, answer) ? (answer as CommentRefusal) : 'invalid';
}

/** Written on this phone, and not taken by the server yet. */
export interface WaitingComment {
  id: string;
  workout: string;
  /** The comment it answers, and the thread that one is in. */
  to: string | null;
  thread: string | null;
  text: string;
  at: number;
  refused?: CommentRefusal;
}

export type CommentRow =
  | { kind: 'comment'; id: string; item: Comment; reply: boolean }
  | { kind: 'waiting'; id: string; item: WaitingComment; reply: boolean }
  /** The first of a thread that still has answers: deleted, or not for me. */
  | { kind: 'missing'; id: string };

/** Threads in the order they began, answers under them in the order they came, what waits at the end of its thread. */
export function commentRows(items: readonly Comment[], waiting: readonly WaitingComment[]): CommentRow[] {
  const known = new Set(items.map((c) => c.id));
  const threads = new Map<string, { at: number; first: CommentRow | null; answers: CommentRow[] }>();
  const threadOf = (id: string, at: number) => {
    const t = threads.get(id) ?? { at, first: null, answers: [] };
    threads.set(id, t);
    return t;
  };
  for (const item of [...items].sort((a, b) => a.at - b.at)) {
    const t = threadOf(item.thread ?? item.id, item.threadAt);
    const row: CommentRow = { kind: 'comment', id: item.id, item, reply: item.thread !== null };
    if (item.thread) t.answers.push(row);
    else t.first = row;
  }
  for (const item of waiting) {
    // Taken by the server, but not cleared here yet.
    if (known.has(item.id)) continue;
    const t = threadOf(item.thread ?? item.id, item.at);
    const row: CommentRow = { kind: 'waiting', id: item.id, item, reply: item.thread !== null };
    if (item.thread) t.answers.push(row);
    else t.first = row;
  }
  return [...threads.entries()]
    .sort(([, a], [, b]) => a.at - b.at)
    .flatMap(([id, t]) => [t.first ?? { kind: 'missing' as const, id: `missing-${id}` }, ...t.answers]);
}

export const commentsLabel = (n: number) => `${n} comment${n === 1 ? '' : 's'}`;

/** Under the box until someone has written their first one. */
export const COMMENT_FIRST_HINT = 'Everyone who can see this workout can read what you write.';

export function commentsOffText(page: Pick<CommentPage, 'mine' | 'allOff' | 'person'>): string {
  if (page.mine) return page.allOff ? 'You turned comments off for all your workouts, in Privacy.' : 'You turned comments off for this workout. What was written is hidden, not deleted.';
  return `${page.person} has turned comments off for this workout. You can still like it.`;
}

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {});
const text = (v: unknown, or: string): string => (typeof v === 'string' && v.trim() ? v.trim() : or);

/** `comments_list`. null: the workout is gone, or not for me. */
export function parseCommentPage(value: unknown): CommentPage | null {
  const v = obj(value);
  if (typeof v.handle !== 'string') return null;
  const items = (Array.isArray(v.items) ? v.items : []).flatMap((raw): Comment[] => {
    const c = obj(raw);
    const at = typeof c.at === 'string' ? Date.parse(c.at) : NaN;
    if (typeof c.id !== 'string' || typeof c.handle !== 'string' || typeof c.text !== 'string' || Number.isNaN(at)) return [];
    const began = typeof c.thread_at === 'string' ? Date.parse(c.thread_at) : NaN;
    return [{
      id: c.id,
      thread: typeof c.thread === 'string' ? c.thread : null,
      threadAt: Number.isNaN(began) ? at : began,
      handle: c.handle,
      name: text(c.name, `@${c.handle}`),
      photo: parsePhoto(c.photo),
      mine: c.mine === true,
      text: c.text,
      at,
      likes: typeof c.likes === 'number' && c.likes > 0 ? c.likes : 0,
      liked: c.liked === true,
    }];
  });
  return { workout: text(v.workout, 'Workout'), handle: v.handle, person: text(v.person, `@${v.handle}`), mine: v.mine === true, open: v.open === true, allOff: v.all_off === true, items };
}
