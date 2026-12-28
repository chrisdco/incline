import { describe, expect, it } from 'vitest';

import { canEditPerson, clerkPerson, keepHiddenKeys, parsePersonEdit } from '@/contracts/access/people';
import type { Tier } from '@/contracts/access/features';

const ID = '3f2b8c1e-1111-4222-8333-444455556666';
const edit = { profileId: ID, status: 'active', on: ['mcp'], off: ['ai.ask'] };

describe('parsePersonEdit', () => {
  it('takes a full edit', () => expect(parsePersonEdit(edit)).toEqual(edit));
  it.each([
    { ...edit, on: ['ai.ask'] },
    { ...edit, on: ['social.feed'] },
    { ...edit, status: 'owner' },
    { ...edit, profileId: undefined },
    { status: 'active' },
    null,
  ])('refuses %j', (body) => expect(parsePersonEdit(body)).toBeNull());
  it('drops anything it does not know, a tier included', () => {
    expect(parsePersonEdit({ ...edit, tier: 'owner' })).toEqual(edit);
  });
});

describe('canEditPerson', () => {
  const p = (id: string, tier: Tier) => ({ id, tier });
  it.each<[Tier, Tier, boolean]>([
    ['owner', 'friend', true],
    ['owner', 'staff', true],
    ['owner', 'owner', false],
    ['staff', 'friend', true],
    ['staff', 'staff', false],
    ['staff', 'owner', false],
    ['tester', 'friend', false],
    ['pro', 'free', false],
  ])('%s → %s: %s', (a, b, ok) => expect(canEditPerson(p('a', a), p('b', b))).toBe(ok));
  it('never yourself', () => expect(canEditPerson(p('a', 'staff'), p('a', 'friend'))).toBe(false));
});

it('keeps switches the page does not show', () => {
  expect(keepHiddenKeys(['mcp'], ['social.feed', 'ai.ask'])).toEqual(['mcp', 'social.feed']);
});

it('reads a Clerk user', () => {
  expect(
    clerkPerson({ id: 'user_1', first_name: 'Sam', last_name: null, primary_email_address_id: 'b', created_at: 1, last_active_at: null, email_addresses: [{ id: 'a', email_address: 'x@y.co' }, { id: 'b', email_address: 'sam@y.co' }] }),
  ).toEqual({ id: 'user_1', name: 'Sam', email: 'sam@y.co', joinedAt: 1, lastActiveAt: null });
  expect(clerkPerson({})).toBeNull();
});
