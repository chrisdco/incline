import { isUuid } from '../people/threads';
import { routeHandle, routeWorkoutId } from '../social/people';

/**
 * In-app inbox (docs/decisions/INBOX.md): server-written items, one list on
 * every surface. The server stores title and body; this file owns kinds,
 * labels, filters and where an item opens, so app and web agree.
 *
 * New kinds: add here, then the SQL that writes them. A kind the client does
 * not know still shows (under "Incline"), so an older app never hides an item.
 */
export const INBOX_GROUPS = [
  { id: 'messages', label: 'Messages' },
  { id: 'friends', label: 'Friends' },
  { id: 'coach', label: 'Coaching' },
  { id: 'ai', label: 'AI limits' },
  { id: 'requests', label: 'Requests' },
  { id: 'incline', label: 'Incline' },
] as const;
export type InboxGroup = (typeof INBOX_GROUPS)[number]['id'];

export const INBOX_KINDS = {
  /** Incline answered something this person sent (threads.sql). */
  message_reply: { group: 'messages' },
  /** Owner/staff: someone wrote, or wrote again after the last note was read. */
  message_new: { group: 'messages' },
  /** Someone asks to coach this person (relationships.sql). */
  coach_invite: { group: 'coach' },
  /** A coach suggests changes to a routine (coach-suggestions.sql). */
  coach_suggestion: { group: 'coach' },
  /** The other side accepted, said no or ended a coach link, or answered a suggestion. */
  coach_update: { group: 'coach' },
  /** Someone asks to follow this person, follows them (public account), or said yes (social.sql). */
  follow_request: { group: 'friends' },
  follow_new: { group: 'friends' },
  follow_accepted: { group: 'friends' },
  /** Someone liked a workout of theirs: one note per workout, kept up to date (social.sql). */
  workout_like: { group: 'friends' },
  /** Someone wrote under a workout of theirs, or answered them: one note per writer and workout (social-comments.sql). */
  workout_comment: { group: 'friends' },
  comment_reply: { group: 'friends' },
  /** Staff took their photo or banner down (social-media.sql). */
  photo_removed: { group: 'incline' },
  /** 80 % of a daily AI allowance used (once per meter per 24 h window). */
  ai_limit_warning: { group: 'ai' },
  /** A request was approved or not, a boost was given, or a boost ended. */
  ai_limit_update: { group: 'ai' },
  /** Owner/staff: someone asked for more AI. */
  ai_limit_request: { group: 'requests' },
  /** Owner/staff: someone reported a person. */
  person_report: { group: 'requests' },
  /** A note from Incline to everyone or one person. */
  announcement: { group: 'incline' },
} as const satisfies Record<string, { group: InboxGroup }>;
export type InboxKind = keyof typeof INBOX_KINDS;

/** Where an item opens. Keys, not URLs: each surface maps them to its own route. */
export type InboxLink = 'ai_limits' | 'admin_usage' | 'thread' | 'admin_thread' | 'coach' | 'coach_suggestion' | 'admin_person' | 'person' | 'follow_requests' | 'workout' | 'comments';

export interface InboxItem {
  id: string;
  kind: string;
  title: string;
  body: string;
  link: string | null;
  data: Record<string, unknown> | null;
  /** Who caused it (a requester, later a friend); null for Incline itself. */
  actor_id: string | null;
  created_at: string;
  read_at: string | null;
}

/** Columns a client selects (own rows only, RLS); lists add `deleted_at is null`. */
export const INBOX_COLUMNS = 'id, kind, title, body, link, data, actor_id, created_at, read_at';
/** Newest first; older items stay until deleted or pruned (180 days). */
export const INBOX_PAGE = 100;

export function inboxGroupOf(kind: string): InboxGroup {
  return (INBOX_KINDS as Record<string, { group: InboxGroup }>)[kind]?.group ?? 'incline';
}

export function inboxGroupLabel(group: InboxGroup): string {
  return INBOX_GROUPS.find((g) => g.id === group)?.label ?? 'Incline';
}

export type InboxFilter = 'all' | 'unread' | InboxGroup;

/** "All", "Unread", then only the groups that have items. */
export function inboxFilters(items: readonly Pick<InboxItem, 'kind'>[]): { id: InboxFilter; label: string }[] {
  const present = new Set(items.map((i) => inboxGroupOf(i.kind)));
  return [
    { id: 'all', label: 'All' },
    { id: 'unread', label: 'Unread' },
    ...INBOX_GROUPS.filter((g) => present.has(g.id)).map((g) => ({ id: g.id as InboxFilter, label: g.label })),
  ];
}

export function filterInbox<T extends Pick<InboxItem, 'kind' | 'read_at'>>(items: readonly T[], filter: InboxFilter): T[] {
  if (filter === 'all') return [...items];
  if (filter === 'unread') return items.filter((i) => !i.read_at);
  return items.filter((i) => inboxGroupOf(i.kind) === filter);
}

/**
 * The line above the list while anything is unread, said with the character
 * (docs/design/MASCOT.md): concerned when an AI limit warning is waiting,
 * otherwise watching. Null when everything is read (the rows speak for
 * themselves, and the empty state has its own face).
 */
/**
 * Tilt's digest line over the inbox. It holds up the envelope as a note
 * arrives (`mail`); a limit warning gets a pointed "look here" instead.
 */
export function inboxDigest(
  items: readonly Pick<InboxItem, 'kind' | 'read_at'>[],
): { mood: 'concerned' | 'idle'; line: string; act: 'mail' | 'point' } | null {
  const unread = items.filter((i) => !i.read_at);
  if (unread.length === 0) return null;
  const n = unread.length;
  const warn = unread.some((i) => i.kind === 'ai_limit_warning');
  const count = `${n} new note${n === 1 ? '' : 's'}`;
  return warn ? { mood: 'concerned', line: `${count}. One is about your AI limit.`, act: 'point' } : { mood: 'idle', line: `${count}.`, act: 'mail' };
}

export function unreadCount(items: readonly Pick<InboxItem, 'read_at'>[]): number {
  return items.reduce((n, i) => n + (i.read_at ? 0 : 1), 0);
}

function meterParam(data: InboxItem['data']): string {
  const m = typeof data?.meter === 'string' && /^[a-z_]{1,32}$/.test(data.meter) ? data.meter : '';
  return m ? `?meter=${m}` : '';
}

/** The thread an item is about, checked because it goes into a route. */
function threadId(data: InboxItem['data']): string | null {
  return isUuid(data?.thread) ? data.thread : null;
}

/** The coach link an item is about. */
function coachLinkId(data: InboxItem['data']): string | null {
  return isUuid(data?.link) ? data.link : null;
}

/** Friends: the same path on the app and the web. */
function peoplePath(item: Pick<InboxItem, 'link' | 'data'>): string | null {
  if (item.link === 'follow_requests') return '/people/list/requests';
  const handle = item.link === 'person' ? routeHandle(item.data?.handle) : null;
  return handle ? `/people/${handle}` : null;
}

/** App route for an item, or null (opens nowhere; admin pages live on the web). */
export function inboxAppHref(item: Pick<InboxItem, 'link' | 'data'>): string | null {
  if (item.link === 'ai_limits') return `/(app)/ai-limit${meterParam(item.data)}`;
  const thread = threadId(item.data);
  if (item.link === 'thread' && thread) return `/(app)/messages/${thread}`;
  const link = coachLinkId(item.data);
  if (item.link === 'coach' && link) return `/(app)/coach/${link}`;
  if (item.link === 'coach_suggestion' && isUuid(item.data?.suggestion)) return `/(app)/coach/suggestion/${item.data.suggestion}`;
  const people = peoplePath(item);
  if (people) return `/(app)${people}`;
  const workout = item.link === 'workout' ? routeWorkoutId(item.data?.workout) : null;
  if (workout) return `/summary/${workout}`;
  const comments = item.link === 'comments' ? routeWorkoutId(item.data?.workout) : null;
  if (comments) return `/(app)/comments/${comments}`;
  return null;
}

export function inboxWebHref(item: Pick<InboxItem, 'link' | 'data'> & { kind?: string }): string | null {
  if (item.link === 'ai_limits') return `/ai-limits${meterParam(item.data)}`;
  if (item.link === 'admin_usage') return '/admin/usage';
  const thread = threadId(item.data);
  if (item.link === 'thread' && thread) return `/messages/${thread}`;
  if (item.link === 'admin_thread' && thread) return `/admin/messages/${thread}`;
  const link = coachLinkId(item.data);
  if (item.link === 'coach' && link) return `/coach/${link}`;
  const people = peoplePath(item);
  if (people) return people;
  const workout = item.link === 'workout' ? routeWorkoutId(item.data?.workout) : null;
  if (workout) return `/workouts/${workout}`;
  const person = item.data?.person;
  if (item.link === 'admin_person' && typeof person === 'string' && /^user_[A-Za-z0-9]+$/.test(person)) {
    return item.kind === 'coach_update' ? `/coaching/${person}` : `/admin/people/${person}`;
  }
  return null;
}

/** "Just now", "3 h", "2 d", then a date: short enough for a row. */
export function inboxAge(iso: string, now: number = Date.now(), locale?: string, timeZone?: string): string {
  const ms = now - Date.parse(iso);
  if (!Number.isFinite(ms) || ms < 60_000) return 'Just now';
  const min = Math.floor(ms / 60_000);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d} d`;
  return new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short', timeZone });
}
