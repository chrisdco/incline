import { describe, expect, it } from 'vitest';

import { resolveAccess, type AccessRow } from '@/contracts/access/features';
import { boostText, parseBoost, requestStatusText, usedText } from '@/contracts/ai/usage';
import { filterInbox, inboxAge, inboxAppHref, inboxFilters, inboxGroupOf, inboxWebHref, unreadCount } from '@/contracts/inbox/items';

const NOW = Date.parse('2026-12-02T12:00:00Z');
const row = (r: Partial<AccessRow>): AccessRow => ({ tier: 'friend', status: 'active', features_on: [], features_off: [], ai_multiplier: null, ...r });

describe('temporary boosts', () => {
  it('raises the multiplier only while the boost runs', () => {
    const until = '2026-12-09T12:00:00Z';
    const a = resolveAccess(row({ ai_boost_multiplier: 3, ai_boost_until: until }), [], NOW);
    expect(a.aiMultiplier).toBe(3);
    expect(a.baseMultiplier).toBe(1);
    expect(a.boostUntil).toBe('2026-12-09T12:00:00.000Z');
    const ended = resolveAccess(row({ ai_boost_multiplier: 3, ai_boost_until: until }), [], Date.parse('2026-12-10T00:00:00Z'));
    expect(ended.aiMultiplier).toBe(1);
    expect(ended.boostUntil).toBeNull();
  });

  it('never lowers a higher base (tester ×5 with a ×2 boost stays ×5)', () => {
    const a = resolveAccess(row({ tier: 'tester', ai_boost_multiplier: 2, ai_boost_until: '2026-12-09T00:00:00Z' }), [], NOW);
    expect(a.aiMultiplier).toBe(5);
    expect(a.boostUntil).toBeNull();
  });

  it('suspended stays at zero whatever the boost', () => {
    const a = resolveAccess(row({ status: 'suspended', ai_boost_multiplier: 5, ai_boost_until: '2026-12-09T00:00:00Z' }), [], NOW);
    expect(a.aiMultiplier).toBe(0);
  });

  it('parses give and clear bodies', () => {
    expect(parseBoost({ user_id: 'user_abc123', multiplier: 3, days: 7 })).toEqual({ ok: true, userId: 'user_abc123', clear: false, multiplier: 3, days: 7 });
    expect(parseBoost({ user_id: 'user_abc123', multiplier: 2 })).toMatchObject({ ok: true, days: null });
    expect(parseBoost({ user_id: 'user_abc123', clear: true })).toEqual({ ok: true, userId: 'user_abc123', clear: true });
    expect(parseBoost({ user_id: 'user_abc123', multiplier: 50, days: 7 })).toEqual({ ok: false, error: 'bad_multiplier' });
    expect(parseBoost({ user_id: 'user_abc123', multiplier: 3, days: 3 })).toEqual({ ok: false, error: 'bad_days' });
    expect(parseBoost({ user_id: "x'; drop", multiplier: 3 })).toEqual({ ok: false, error: 'bad_user' });
  });

  it('writes boost, request and percent text', () => {
    expect(boostText(3, null)).toBeNull();
    expect(boostText(3, '2026-12-09T12:00:00Z', 'en-GB')).toBe('Boosted to ×3 until 9 Dec');
    expect(requestStatusText({ status: 'approved', granted_multiplier: 2, granted_until: null })).toBe('Approved: your limits are ×2.');
    expect(usedText({ used: 12, limit: 150 })).toBe('12 of 150 · 8%');
    expect(usedText({ used: 0, limit: 0 })).toBe('0 of 0 · 0%');
  });
});

describe('inbox', () => {
  const items = [
    { kind: 'ai_limit_warning', read_at: null, link: 'ai_limits', data: { meter: 'chat' } },
    { kind: 'ai_limit_request', read_at: '2026-12-01T00:00:00Z', link: 'admin_usage', data: null },
    { kind: 'something_new', read_at: null, link: null, data: null },
  ];

  it('groups unknown kinds under Incline so an old app never hides an item', () => {
    expect(inboxGroupOf('something_new')).toBe('incline');
    expect(inboxGroupOf('ai_limit_update')).toBe('ai');
  });

  it('offers only filters that have items, and filters by them', () => {
    expect(inboxFilters(items).map((f) => f.id)).toEqual(['all', 'unread', 'ai', 'requests', 'incline']);
    expect(inboxFilters(items.slice(0, 1)).map((f) => f.id)).toEqual(['all', 'unread', 'ai']);
    expect(filterInbox(items, 'unread')).toHaveLength(2);
    expect(filterInbox(items, 'requests')).toHaveLength(1);
    expect(unreadCount(items)).toBe(2);
  });

  it('maps links per surface and refuses odd meter values', () => {
    expect(inboxAppHref(items[0])).toBe('/(app)/ai-limit?meter=chat');
    expect(inboxWebHref(items[0])).toBe('/ai-limits?meter=chat');
    expect(inboxAppHref(items[1])).toBeNull();
    expect(inboxWebHref(items[1])).toBe('/admin/usage');
    expect(inboxAppHref({ link: 'ai_limits', data: { meter: '../x' } })).toBe('/(app)/ai-limit');
  });

  it('ages items briefly', () => {
    expect(inboxAge('2026-12-02T11:59:30Z', NOW)).toBe('Just now');
    expect(inboxAge('2026-12-02T09:00:00Z', NOW)).toBe('3 h');
    expect(inboxAge('2026-11-30T12:00:00Z', NOW)).toBe('2 d');
  });
});
