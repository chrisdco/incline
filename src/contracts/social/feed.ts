/**
 * Recent workouts with friends in it (docs/decisions/FRIENDS.md): how the two
 * lists become one, how long friends' cards are kept on the phone, and the
 * words for who sees one workout. What a person may see is the server's
 * (`social_feed`, `social_workout` in supabase/social.sql).
 */
import { effectiveAudience, type AccountVisibility, type Audience } from './visibility';

export const FEED_VIEWS = [
  { value: 'all', label: 'All' },
  { value: 'following', label: 'Following' },
  { value: 'mine', label: 'Mine' },
] as const;
export type FeedView = (typeof FEED_VIEWS)[number]['value'];
export function isFeedView(v: unknown): v is FeedView {
  return FEED_VIEWS.some((x) => x.value === v);
}

/** Friends' cards from the last visit are shown offline this long, then dropped. */
export const FEED_KEEP_DAYS = 7;
export function feedStillKept(savedAt: number | null, now: number): boolean {
  return savedAt != null && now - savedAt < FEED_KEEP_DAYS * 86_400_000;
}

/** One loaded list, newest first. `more`: the server or the database has older ones. */
export interface FeedPart<T> {
  items: readonly T[];
  more: boolean;
}

/**
 * Two lists as one, newest first. It ends where the shorter-reaching list with
 * more to load ends: older ones of the other would later get rows above them.
 * `load` says which to read next.
 */
export function mergeFeed<A, B>(mine: FeedPart<A>, theirs: FeedPart<B>, mineAt: (a: A) => number, theirsAt: (b: B) => number): {
  items: ({ from: 'mine'; item: A } | { from: 'theirs'; item: B })[];
  load: { mine: boolean; theirs: boolean };
} {
  const reach = (part: FeedPart<unknown>, last: number | null) => (part.more && last != null ? last : -Infinity);
  const a = reach(mine, mine.items.length ? mineAt(mine.items[mine.items.length - 1]!) : null);
  const b = reach(theirs, theirs.items.length ? theirsAt(theirs.items[theirs.items.length - 1]!) : null);
  const end = Math.max(a, b);
  const items = [
    ...mine.items.map((item) => ({ from: 'mine' as const, item, at: mineAt(item) })),
    ...theirs.items.map((item) => ({ from: 'theirs' as const, item, at: theirsAt(item) })),
  ].filter((x) => x.at >= end);
  items.sort((x, y) => y.at - x.at);
  return { items, load: { mine: mine.more && a === end, theirs: theirs.more && b === end } };
}

/** What one workout can be set to; null follows Privacy. */
export const WORKOUT_AUDIENCES: readonly (Audience | null)[] = [null, 'followers', 'only_me'];

export interface WorkoutAudience {
  account: AccountVisibility;
  /** Privacy, Workouts. */
  section: Audience;
  /** This workout's own choice. */
  item: Audience | null;
  startedAt: number;
  /** When I turned Friends on; null: the server didn't say. */
  since: number | null;
  shareOlder: boolean;
}

/** Not "only you": a coach you share training with still sees it (visibility.ts). */
export const HIDDEN = 'Not shared with friends';

/** The line under a finished workout, and what each choice would mean. */
export function whoSees(w: WorkoutAudience): string {
  const audience = effectiveAudience(w.account, w.section, w.item);
  if (audience === 'only_me') return HIDDEN;
  if (!w.shareOlder && w.since != null && w.startedAt < w.since) return `${HIDDEN}: it’s from before you turned on Friends`;
  return audience === 'everyone' ? 'Everyone on Incline can see this' : 'Followers can see this';
}

export function audienceChoice(choice: Audience | null, account: AccountVisibility, section: Audience): { title: string; hint: string } {
  const say: Record<Audience, string> = { everyone: 'Everyone on Incline', followers: 'People who follow you', only_me: 'Nobody in Friends' };
  if (choice === null) return { title: 'As in Privacy', hint: `${say[effectiveAudience(account, section)]}. Changes when you change Privacy.` };
  if (choice === 'only_me') return { title: 'Only me', hint: 'Nobody in Friends sees it. A coach you share your training with still does.' };
  return choice === 'everyone' ? { title: 'Everyone', hint: say[effectiveAudience(account, 'everyone')] + '.' } : { title: 'Followers', hint: `${say.followers}.` };
}

export interface Likes {
  likes: number;
  /** By me. */
  liked: boolean;
}

/** The server's likes with my own latest tap on top, sent or not. */
export function withMyLike<T extends Likes>(server: T, mine: boolean | undefined): T {
  if (mine === undefined || mine === server.liked) return server;
  return { ...server, liked: mine, likes: Math.max(0, server.likes + (mine ? 1 : -1)) };
}

export const likesLabel = (n: number) => `${n} like${n === 1 ? '' : 's'}`;

export interface Counts {
  likes: number;
  comments: number;
}
/** `social_my_counts`: likes and comments per workout id, only those that have any. */
export function parseMyCounts(value: unknown): Record<string, Counts> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  const n = (v: unknown) => (typeof v === 'number' && v > 0 ? v : 0);
  return Object.fromEntries(
    Object.entries(value as Record<string, { likes?: unknown; comments?: unknown } | null>)
      .map(([id, c]): [string, Counts] => [id, { likes: n(c?.likes), comments: n(c?.comments) }])
      .filter(([, c]) => c.likes + c.comments > 0),
  );
}
