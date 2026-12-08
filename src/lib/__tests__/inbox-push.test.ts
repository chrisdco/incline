import { describe, expect, it } from 'vitest';

import { INBOX_KINDS } from '@/contracts/inbox/items';
import {
  inboxPushMessage,
  isExpoPushToken,
  isInboxPushData,
  PUSH_CHANNEL_ID,
  PUSH_KINDS,
  pushErrorAction,
  pushWanted,
  sanitizeMutedKinds,
} from '@/contracts/inbox/push';
import { tokenErrorStatus } from '@/lib/push/token-error';
import { pathForNotificationPayload } from '@/lib/notifications/routes';
import { isNotificationPayload } from '@/lib/notifications/types';

const item = { id: 'a1', title: 'Request approved', body: 'You have 2× AI for 7 days.', link: 'ai_limits', data: { meter: 'chat' } };

describe('inbox push contract', () => {
  it('every toggle is a known inbox kind, each once', () => {
    const kinds = PUSH_KINDS.map((k) => k.kind);
    expect(new Set(kinds).size).toBe(kinds.length);
    for (const k of kinds) expect(k in INBOX_KINDS).toBe(true);
  });

  it('muted kinds are cleaned, unique and sorted', () => {
    expect(sanitizeMutedKinds(['b_kind', 'a_kind', 'b_kind', 'BAD KIND', 3, null])).toEqual(['a_kind', 'b_kind']);
    expect(sanitizeMutedKinds('nope')).toEqual([]);
  });

  it('a kind is sent unless muted, including kinds newer than the app', () => {
    expect(pushWanted('announcement', ['announcement'])).toBe(false);
    expect(pushWanted('social.follow', ['announcement'])).toBe(true);
    expect(pushWanted('announcement', null)).toBe(true);
  });

  it('accepts Expo tokens only', () => {
    expect(isExpoPushToken('ExponentPushToken[abcdefgh1234]')).toBe(true);
    expect(isExpoPushToken('ExpoPushToken[abcdefgh1234]')).toBe(true);
    expect(isExpoPushToken('fcm-raw-token')).toBe(false);
    expect(isExpoPushToken('ExponentPushToken[]')).toBe(false);
  });

  it('builds one message per device on the inbox channel, carrying keys not URLs', () => {
    const m = inboxPushMessage(item, 'ExponentPushToken[abcdefgh1234]');
    expect(m.channelId).toBe(PUSH_CHANNEL_ID);
    expect(m.data).toEqual({ type: 'inbox', id: 'a1', link: 'ai_limits', meter: 'chat' });
    expect(isInboxPushData(m.data)).toBe(true);
    expect(inboxPushMessage({ ...item, body: '  ' }, 't').body).toBeUndefined();
    expect(inboxPushMessage({ ...item, body: 'x'.repeat(400) }, 't').body?.length).toBeLessThanOrEqual(178);
    expect(inboxPushMessage({ ...item, data: { meter: '../evil' } }, 't').data.meter).toBeUndefined();
  });

  it('forgets a device only when Expo says it is gone', () => {
    expect(pushErrorAction('DeviceNotRegistered')).toBe('drop_token');
    expect(pushErrorAction('InvalidCredentials')).toBe('note');
    expect(pushErrorAction(undefined)).toBe('note');
  });
});

describe('inbox push on the phone', () => {
  it('a tapped push opens its page, or the inbox', () => {
    const withPage = { type: 'inbox', id: 'a1', link: 'ai_limits', meter: 'chat' };
    expect(isNotificationPayload(withPage)).toBe(true);
    expect(pathForNotificationPayload(withPage as never)).toBe('/(app)/ai-limit?meter=chat');
    expect(pathForNotificationPayload({ type: 'inbox', id: 'a2', link: 'admin_usage' })).toBe('/(app)/inbox');
    expect(isNotificationPayload({ type: 'inbox' })).toBe(false);
  });

  it('a build without Firebase is "unsupported", a network failure is retried', () => {
    expect(tokenErrorStatus('Default FirebaseApp is not initialized in this process')).toBe('unsupported');
    expect(tokenErrorStatus('Network request failed')).toBe('pending');
  });
});
