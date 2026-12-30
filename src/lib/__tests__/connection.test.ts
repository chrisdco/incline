import { describe, expect, it } from 'vitest';

import { sendChangeNow, signInServerReachable } from '@/lib/connection';

describe('signInServerReachable', () => {
  const isAnswer = (e: unknown) => e === 'refused';
  it('counts a token or a refusal as reached', async () => {
    expect(await signInServerReachable(async () => 'token', isAnswer)).toBe(true);
    expect(await signInServerReachable(() => Promise.reject('refused'), isAnswer)).toBe(true);
  });
  it('is not reached on a network error or silence', async () => {
    expect(await signInServerReachable(() => Promise.reject(new Error('offline')), isAnswer)).toBe(false);
    expect(await signInServerReachable(() => new Promise(() => {}), isAnswer, 5)).toBe(false);
  });
  it('asks past the saved token', async () => {
    let asked: unknown;
    await signInServerReachable(async (o) => { asked = o; return 'token'; }, isAnswer);
    expect(asked).toEqual({ skipCache: true });
  });
});

describe('sendChangeNow', () => {
  it('syncs again when another sync was already past its upload', async () => {
    let syncs = 0;
    const sent = await sendChangeNow(async () => { syncs++; return { ok: true }; }, async () => syncs < 2, { pauseMs: 1 });
    expect([sent, syncs]).toEqual([true, 2]);
  });
  it('says so when the change is still waiting', async () => {
    expect(await sendChangeNow(async () => ({ ok: false }), async () => true)).toBe(false);
    expect(await sendChangeNow(() => new Promise(() => {}), async () => true, { waitMs: 5 })).toBe(false);
  });
  it('is fine when the change went out and something else failed', async () => {
    expect(await sendChangeNow(async () => ({ ok: false }), async () => false)).toBe(true);
  });
});
