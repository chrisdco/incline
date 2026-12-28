import { describe, expect, it } from 'vitest';

import { parseSavedRest, restTick, restToResume } from '@/lib/rest-clock';
import { previousSets } from '@/lib/set-marker';

describe('restTick', () => {
  const rest = { deadline: 100_000, remaining: 60 };
  it('counts from the wall clock, also after a long time in the background', () => {
    expect(restTick(rest, 40_000)).toEqual({ done: false, remaining: 60, deadline: 100_000 });
    expect(restTick(rest, 95_500)).toEqual({ done: false, remaining: 5, deadline: 100_000 });
    expect(restTick(rest, 100_000)).toEqual({ done: true });
    expect(restTick(rest, 900_000)).toEqual({ done: true });
  });
  it('a clock set back an hour does not add an hour of rest', () => {
    const now = 60_000 - 3_600_000;
    expect(restTick(rest, now)).toEqual({ done: false, remaining: 60, deadline: now + 60_000 });
  });
});

describe('a saved rest', () => {
  it('survives junk and never belongs to another workout', () => {
    expect(parseSavedRest('{')).toBeNull();
    expect(parseSavedRest('{"sessionId":1}')).toBeNull();
    const saved = parseSavedRest('{"sessionId":1,"deadline":100000,"total":90}');
    expect(restToResume(saved, 2, 50_000)).toBeNull();
    expect(restToResume(saved, 1, 50_000)).toMatchObject({ remaining: 50 });
  });
});

describe('previousSets ("last time" per row)', () => {
  it('lines up working sets with working sets; a warm-up never offers the working weight', () => {
    const today = ['warmup', 'warmup', 'working', 'drop', 'working', 'failure', 'working'].map((setType) => ({ setType }));
    expect(previousSets(today, [100, 95, 90])).toEqual([null, null, 100, null, 95, 90, null]);
  });
});
