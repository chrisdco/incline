import { describe, expect, it } from 'vitest';

import { inviteErrorFrom, inviteFromClerk, parseNewInvite, parseStartingDefaults, profileIdFrom } from '@/contracts/access/invites';

const ID = '3f2b8c1e-1111-4222-8333-444455556666';

describe('parseNewInvite', () => {
  it('cleans the email', () => {
    expect(parseNewInvite({ email: '  Sam@Example.com ', profile_id: ID })).toEqual({ email: 'sam@example.com', profileId: ID });
  });
  it.each([{ email: 'sam', profile_id: ID }, { email: 'a@b.co, c@d.co', profile_id: ID }, { email: 'a@b.co', profile_id: 'owner' }, { email: 'a@b.co' }, null])(
    'refuses %j',
    (body) => expect(parseNewInvite(body)).toBeNull(),
  );
});

describe('profileIdFrom', () => {
  it('reads only a profile id, never a tier', () => {
    expect(profileIdFrom({ incline_profile: ID })).toBe(ID);
    expect(profileIdFrom({ incline_profile: 'owner', tier: 'owner' })).toBeNull();
    expect(profileIdFrom(undefined)).toBeNull();
  });
});

describe('inviteFromClerk', () => {
  const raw = { id: 'inv_1', email_address: 'a@b.co', status: 'pending', created_at: 5, public_metadata: { incline_profile: ID }, url: 'https://x.test/t' };
  it('maps a pending invite with its link', () => {
    expect(inviteFromClerk(raw)).toEqual({ id: 'inv_1', email: 'a@b.co', status: 'pending', profileId: ID, createdAt: 5, url: 'https://x.test/t' });
  });
  it('drops the link once it is used or cancelled', () => {
    expect(inviteFromClerk({ ...raw, status: 'accepted' })?.url).toBeNull();
    expect(inviteFromClerk({ ...raw, status: 'revoked' })?.url).toBeNull();
  });
  it('ignores anything else', () => expect(inviteFromClerk({ id: 1 })).toBeNull());
});

describe('inviteErrorFrom', () => {
  it('names the cases the sender can act on', () => {
    expect(inviteErrorFrom(422, { errors: [{ code: 'form_identifier_exists' }] })).toBe('already_member');
    expect(inviteErrorFrom(400, { errors: [{ code: 'duplicate_record' }] })).toBe('already_invited');
    expect(inviteErrorFrom(429, null)).toBe('rate_limited');
    expect(inviteErrorFrom(500, null)).toBe('unavailable');
  });
});

describe('parseStartingDefaults', () => {
  it('keeps valid values and drops the rest', () => {
    expect(parseStartingDefaults({ experience: 'beginner', showRpe: false, weeklyGoal: 3, restSeconds: 5, unit: 'stone', x: 1 })).toEqual({
      experience: 'beginner',
      showRpe: false,
      weeklyGoal: 3,
    });
    expect(parseStartingDefaults([])).toEqual({});
    expect(parseStartingDefaults(null)).toEqual({});
  });
});
