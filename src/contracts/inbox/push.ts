/**
 * Push for inbox items (docs/decisions/INBOX.md, "Push"). Push is a delivery
 * channel for `inbox_items` rows, never a second source: the item is in the
 * inbox whether or not a push reached the phone.
 *
 * Shared by the app (Notifications screen toggles, tap routing) and the
 * `send-push` edge function (message shape, mutes, Expo ticket errors), so
 * both read one list of kinds and one payload.
 */
import { INBOX_KINDS, type InboxItem } from './items';

/**
 * Off until there is one plan for who sends what, and when (owner, 2026-12-28).
 * While false the app shows no push switch and registers no phone, so nothing
 * can be sent. Turning it on also
 * needs a build that has the Firebase file.
 */
export const PUSH_READY: boolean = false;

/** Android channel the app creates before asking for a token; pushes post to it. */
export const PUSH_CHANNEL_ID = 'inbox';
export const PUSH_CHANNEL_NAME = 'Inbox';

/** Toggles on the Notifications screen, in order. `staff`: shown only to people who get that kind. */
export const PUSH_KINDS = [
  { kind: 'ai_limit_update', label: 'AI limit updates', hint: 'A request answered, a boost given or ended' },
  { kind: 'ai_limit_warning', label: 'AI limit heads-up', hint: 'When a daily AI allowance is 80% used' },
  { kind: 'ai_limit_request', label: 'AI requests', hint: 'Someone asked for more AI', staff: true },
  { kind: 'announcement', label: 'News from Incline', hint: 'Notes from the Incline team' },
] as const satisfies readonly { kind: keyof typeof INBOX_KINDS; label: string; hint: string; staff?: boolean }[];

const KIND_RE = /^[a-z][a-z0-9_.]{1,47}$/;
/** Same bound as the `push_tokens.muted_kinds` check. */
export const PUSH_MAX_MUTED = 32;

/** Kinds a device turned off: valid kind names, unique, sorted, capped. */
export function sanitizeMutedKinds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const kinds = value.filter((k): k is string => typeof k === 'string' && KIND_RE.test(k));
  return [...new Set(kinds)].sort().slice(0, PUSH_MAX_MUTED);
}

/** A kind nobody muted is sent, including kinds newer than the app (they show under "Incline"). */
export function pushWanted(kind: string, mutedKinds: readonly string[] | null | undefined): boolean {
  return !(mutedKinds ?? []).includes(kind);
}

/** `ExponentPushToken[…]` / `ExpoPushToken[…]`; the SQL check uses the same shape. */
export function isExpoPushToken(token: unknown): token is string {
  return typeof token === 'string' && /^Expo(nent)?PushToken\[[^\]\s]{8,200}\]$/.test(token);
}

/** What a push carries back to the app on tap. Keys, not URLs (like the inbox). */
export interface InboxPushData {
  type: 'inbox';
  id: string;
  link: string | null;
  meter?: string;
}

export function isInboxPushData(value: unknown): value is InboxPushData {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return v.type === 'inbox' && typeof v.id === 'string' && (v.link == null || typeof v.link === 'string');
}

/** One Expo push message (https://docs.expo.dev/push-notifications/sending-notifications/). */
export interface ExpoPushMessage {
  to: string;
  title: string;
  body?: string;
  data: InboxPushData;
  channelId: string;
  sound: 'default';
  priority: 'default' | 'high';
}

const PUSH_BODY_MAX = 178;

export function inboxPushMessage(
  item: Pick<InboxItem, 'id' | 'title' | 'body' | 'link' | 'data'>,
  token: string,
): ExpoPushMessage {
  const meter = typeof item.data?.meter === 'string' && /^[a-z_]{1,32}$/.test(item.data.meter) ? item.data.meter : undefined;
  const body = item.body.trim();
  return {
    to: token,
    title: item.title,
    ...(body ? { body: body.length > PUSH_BODY_MAX ? `${body.slice(0, PUSH_BODY_MAX - 1)}…` : body } : {}),
    data: { type: 'inbox', id: item.id, link: item.link, ...(meter ? { meter } : {}) },
    channelId: PUSH_CHANNEL_ID,
    sound: 'default',
    priority: 'high',
  };
}

/**
 * What to do after an Expo ticket or receipt error:
 * - `drop_token`: the device uninstalled or the token rotated; forget it.
 * - `note`: keep the token, record the error (credentials, a too-big message).
 * Whole-request failures (network, 429, 5xx) are retried by the caller instead.
 */
export function pushErrorAction(error: string | undefined): 'drop_token' | 'note' {
  return error === 'DeviceNotRegistered' ? 'drop_token' : 'note';
}

/** Expo accepts at most 100 messages per send and 1000 ids per receipt read. */
export const EXPO_SEND_CHUNK = 100;
export const EXPO_RECEIPT_CHUNK = 1000;
