import { describe, expect, it } from 'vitest';

import { inboxDigest } from '@/contracts/inbox/items';
import { periodHeadlineText } from '@/contracts/progress/period-headline';
import {
  DEFAULT_MASCOT,
  greetingMood,
  idleBeat,
  isStreakMilestone,
  MASCOT_ABOUT,
  MASCOT_NAME,
  mascotLabel,
  milestonesMood,
  periodMood,
  isMascotPref,
  MASCOT_MOOD_COPY,
  MASCOT_MOODS,
  MASCOT_STYLE_COPY,
  MASCOT_STYLES,
  mascotShapes,
} from '@/contracts/visual/mascot';
import { pickAccountPrefs } from '@/sync/account-prefs';

describe('mascot contract', () => {
  it('draws every look in every mood inside the 24 box', () => {
    for (const style of MASCOT_STYLES) {
      for (const mood of MASCOT_MOODS) {
        const shapes = mascotShapes(style, mood);
        expect(shapes.length).toBeGreaterThan(0);
        for (const s of shapes) {
          if (s.kind === 'rect') {
            expect(s.x).toBeGreaterThanOrEqual(0);
            expect(s.x + s.w).toBeLessThanOrEqual(24);
            expect(s.y).toBeGreaterThanOrEqual(0);
            expect(s.y + s.h).toBeLessThanOrEqual(24);
          }
          if (s.kind === 'circle') {
            expect(s.cx - s.r).toBeGreaterThanOrEqual(0);
            expect(s.cx + s.r).toBeLessThanOrEqual(24);
          }
          if (s.kind === 'path') expect(s.d).not.toMatch(/NaN|undefined/);
        }
      }
    }
  });

  it('gives each mood a distinct drawing per look (no silent duplicates)', () => {
    for (const style of MASCOT_STYLES) {
      const seen = new Set(MASCOT_MOODS.map((m) => JSON.stringify(mascotShapes(style, m))));
      // happy/excited share eyes on the bare look but excited adds sparks.
      expect(seen.size).toBe(MASCOT_MOODS.length);
    }
  });

  it('has copy for every look and mood', () => {
    for (const s of [...MASCOT_STYLES, 'off'] as const) expect(MASCOT_STYLE_COPY[s].label).toBeTruthy();
    for (const m of MASCOT_MOODS) expect(MASCOT_MOOD_COPY[m]).toBeTruthy();
  });

  it('validates prefs and defaults to eyes', () => {
    expect(DEFAULT_MASCOT).toBe('eyes');
    expect(isMascotPref('wave')).toBe(true);
    expect(isMascotPref('off')).toBe(true);
    expect(isMascotPref('dumbbell')).toBe(false);
    expect(isMascotPref(undefined)).toBe(false);
    expect(pickAccountPrefs({}).mascot).toBe('eyes');
    expect(pickAccountPrefs({ mascot: 'pill' }).mascot).toBe('pill');
    expect(pickAccountPrefs({ mascot: 'nope' }).mascot).toBe('eyes');
  });

  it('keeps idle beats short and spaced', () => {
    expect(idleBeat(() => 0)).toEqual({ waitMs: 3000, mood: 'glance', holdMs: 900 });
    expect(idleBeat(() => 0.99).mood).toBe('blink');
    expect(idleBeat(() => 0.99).waitMs).toBeLessThanOrEqual(7000);
  });

  it('keeps the name in one place', () => {
    expect(MASCOT_NAME).toBe('Tilt');
    expect(mascotLabel('idle')).toBe(`${MASCOT_NAME}, watching`);
    expect(MASCOT_ABOUT.startsWith(MASCOT_NAME)).toBe(true);
    expect(MASCOT_STYLE_COPY.off.hint).toContain(MASCOT_NAME);
  });

  it('picks moods by meaning', () => {
    expect(isStreakMilestone(4)).toBe(true);
    expect(isStreakMilestone(8)).toBe(true);
    expect(isStreakMilestone(0)).toBe(false);
    expect(isStreakMilestone(5)).toBe(false);
    expect(greetingMood({ streakWeeks: 8, weekSessions: 0, weeklyGoal: 3 })).toBe('excited');
    expect(greetingMood({ streakWeeks: 2, weekSessions: 3, weeklyGoal: 3 })).toBe('happy');
    expect(greetingMood({ streakWeeks: 2, weekSessions: 3, weeklyGoal: 0 })).toBe('idle');
    expect(periodMood({ sessions: 0, records: 2 })).toBe('idle');
    expect(periodMood({ sessions: 5, records: 1 })).toBe('excited');
    expect(periodMood({ sessions: 5, records: 0, volumeDeltaPct: 12 })).toBe('happy');
    expect(periodMood({ sessions: 5, records: 0, volumeDeltaPct: -30 })).toBe('idle');
    expect(milestonesMood(0, 10)).toBe('idle');
    expect(milestonesMood(3, 10)).toBe('happy');
    expect(milestonesMood(10, 10)).toBe('excited');
  });

  it('reads out unread inbox notes, concerned for a limit warning', () => {
    expect(inboxDigest([{ kind: 'announcement', read_at: '2026-12-01' }])).toBeNull();
    expect(inboxDigest([{ kind: 'announcement', read_at: null }])).toEqual({ mood: 'idle', line: '1 new note.' });
    expect(
      inboxDigest([
        { kind: 'announcement', read_at: null },
        { kind: 'ai_limit_warning', read_at: null },
      ]),
    ).toEqual({ mood: 'concerned', line: '2 new notes. One is about your AI limit.' });
  });

  it('words the Progress summary the same on every surface', () => {
    expect(periodHeadlineText({ sessions: 0 }, '30d')).toBe('No workouts in the last 30 days yet.');
    expect(periodHeadlineText({ sessions: 4, volumeDeltaPct: -12.4 }, '30d')).toBe("4 sessions in the last 30 days, this week's volume down 12% on last week.");
    expect(periodHeadlineText({ sessions: 1, records: 2, topMuscle: 'Back' }, 'all')).toBe('1 session so far, 2 records. Most work went to back.');
  });
});
