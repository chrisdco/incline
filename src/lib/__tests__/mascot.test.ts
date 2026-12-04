import { describe, expect, it } from 'vitest';

import {
  DEFAULT_MASCOT,
  idleBeat,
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
});
