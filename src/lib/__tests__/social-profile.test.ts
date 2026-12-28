import { describe, expect, it } from 'vitest';

import {
  AUDIENCES,
  DEFAULT_VISIBILITY,
  canSee,
  compactVisibility,
  describeVisibility,
  effectiveAudience,
  hiddenSections,
  isLockedFor,
  projectProfile,
  resolveVisibility,
  type Audience,
  type Viewer,
} from '@/contracts/social/visibility';
import { normalizeHandle, suggestHandle, validateHandle } from '@/contracts/social/handle';
import { profileMood, weekGoalStates, weekStreak, weeklyBuckets } from '@/contracts/social/profile';

describe('visibility truth table', () => {
  const viewers: Viewer[] = ['self', 'follower', 'signed_in'];
  // expected[account][audience][viewer]
  const expected: Record<'private' | 'public', Record<Audience, Record<Viewer, boolean>>> = {
    private: {
      everyone: { self: true, follower: true, signed_in: false },
      followers: { self: true, follower: true, signed_in: false },
      only_me: { self: true, follower: false, signed_in: false },
    },
    public: {
      everyone: { self: true, follower: true, signed_in: true },
      followers: { self: true, follower: true, signed_in: false },
      only_me: { self: true, follower: false, signed_in: false },
    },
  };
  for (const account of ['private', 'public'] as const) {
    for (const audience of AUDIENCES) {
      for (const viewer of viewers) {
        it(`${account} / ${audience} / ${viewer}`, () => {
          expect(canSee(viewer, account, audience)).toBe(expected[account][audience][viewer]);
        });
      }
    }
  }

  it('item override replaces the section setting, still capped by a private account', () => {
    expect(effectiveAudience('public', 'followers', 'everyone')).toBe('everyone');
    expect(effectiveAudience('private', 'followers', 'everyone')).toBe('followers');
    expect(effectiveAudience('public', 'everyone', 'only_me')).toBe('only_me');
    expect(canSee('follower', 'public', 'followers', 'only_me')).toBe(false);
  });

  it('private accounts lock non-followers to the header', () => {
    expect(isLockedFor('signed_in', 'private')).toBe(true);
    expect(isLockedFor('follower', 'private')).toBe(false);
    expect(isLockedFor('signed_in', 'public')).toBe(false);
  });
});

describe('stored settings', () => {
  it('defaults keep body data and photos to the owner', () => {
    expect(DEFAULT_VISIBILITY.photos).toBe('only_me');
    expect(DEFAULT_VISIBILITY.bodyweight).toBe('only_me');
    expect(DEFAULT_VISIBILITY.measurements).toBe('only_me');
    expect(hiddenSections('follower', 'private', DEFAULT_VISIBILITY)).toEqual(['photos', 'bodyweight', 'measurements']);
  });

  it('resolves partial, bad and JSON-string input', () => {
    expect(resolveVisibility(null)).toEqual(DEFAULT_VISIBILITY);
    expect(resolveVisibility('not json')).toEqual(DEFAULT_VISIBILITY);
    expect(resolveVisibility('{"workouts":"only_me","bogus":"everyone","photos":"nope"}')).toEqual({
      ...DEFAULT_VISIBILITY,
      workouts: 'only_me',
    });
  });

  it('compacts to the non-default keys only', () => {
    expect(compactVisibility({ ...DEFAULT_VISIBILITY, stats: 'everyone' })).toEqual({ stats: 'everyone' });
  });

  it('projects hidden sections away and describes the effective table', () => {
    const p = projectProfile({ workouts: [1], bodyweight: 80, stats: {} }, 'follower', 'private', DEFAULT_VISIBILITY);
    expect(Object.keys(p).sort()).toEqual(['stats', 'workouts']);
    const d = describeVisibility('private', { ...DEFAULT_VISIBILITY, stats: 'everyone' });
    expect(d.sections.stats).toBe('followers');
    expect(d.summary).toContain('Private account');
  });
});

describe('handles', () => {
  it('normalizes and validates', () => {
    expect(normalizeHandle('  @Chris_D ')).toBe('chris_d');
    expect(validateHandle('Chris_D')).toEqual({ ok: true, handle: 'chris_d' });
    const bad: [string, string][] = [
      ['', 'empty'],
      ['ab', 'too_short'],
      ['a'.repeat(21), 'too_long'],
      ['1abc', 'start'],
      ['abc-d', 'chars'],
      ['ab..c', 'dots'],
      ['abc.', 'dots'],
      ['support', 'reserved'],
      ['incline_team', 'reserved'],
    ];
    for (const [raw, problem] of bad) {
      const r = validateHandle(raw);
      expect(r.ok, raw).toBe(false);
      if (!r.ok) expect(r.problem, raw).toBe(problem);
    }
  });

  it('suggests a valid handle from any name', () => {
    expect(suggestHandle("Chris D'Costa")).toBe('chris_d_costa');
    for (const n of ['', 'Al', '123', 'Support', 'Zoë Ångström', 'incline']) {
      expect(validateHandle(suggestHandle(n)).ok, n).toBe(true);
    }
  });
});

describe('profile page logic', () => {
  it('picks Tilt’s mood by meaning, PR first', () => {
    const none = { trainedToday: false, recentPr: false, streakAtRisk: false, restDay: false };
    expect(profileMood(none).mood).toBe('idle');
    expect(profileMood({ ...none, restDay: true }).mood).toBe('sleep');
    expect(profileMood({ ...none, restDay: true, streakAtRisk: true }).mood).toBe('concerned');
    expect(profileMood({ ...none, trainedToday: true, streakAtRisk: true }).mood).toBe('happy');
    expect(profileMood({ ...none, trainedToday: true, recentPr: true }).mood).toBe('excited');
  });

  it('buckets workouts into weeks, oldest first, and reads the goal strip', () => {
    const now = new Date(2026, 11, 9, 12).getTime(); // Wed 9 Dec 2026
    const day = 86_400_000;
    const w = (daysAgo: number, vol = 1000) => ({ startedAt: now - daysAgo * day, volumeKg: vol, durationMs: 3_600_000 });
    const b = weeklyBuckets([w(0), w(1), w(7), w(15), w(200)], now, 1, 4);
    expect(b).toHaveLength(4);
    expect(b.map((x) => x.sessions)).toEqual([0, 1, 1, 2]);
    expect(b[3].volumeKg).toBe(2000);
    expect(weekGoalStates(b, 2)).toEqual(['none', 'partial', 'partial', 'met']);
    expect(weekStreak(b)).toBe(3);
    expect(weekStreak([...b.slice(0, 3), { ...b[3], sessions: 0 }])).toBe(2);
  });
});
