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
  liftFace,
  periodMood,
  reportMood,
  isMascotPref,
  MASCOT_MOOD_COPY,
  MASCOT_MOODS,
  MASCOT_STYLE_COPY,
  MASCOT_STYLES,
  mascotShapes,
  askWorkingAct,
  MASCOT_ACT_NAMES,
  MASCOT_ACTS,
  MASCOT_GAZES,
  MASCOT_PROP_COPY,
  MASCOT_PROPS,
  mascotActStep,
  mascotPicture,
  mascotSide,
  mascotWidth,
  type MascotPose,
  type MascotShape,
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
    expect(inboxDigest([{ kind: 'announcement', read_at: null }])).toEqual({ mood: 'idle', line: '1 new note.', act: 'mail' });
    expect(
      inboxDigest([
        { kind: 'announcement', read_at: null },
        { kind: 'ai_limit_warning', read_at: null },
      ]),
    ).toEqual({ mood: 'concerned', line: '2 new notes. One is about your AI limit.', act: 'point' });
  });

  it('words the Progress summary the same on every surface', () => {
    expect(periodHeadlineText({ sessions: 0 }, '30d')).toBe('No workouts in the last 30 days yet.');
    expect(periodHeadlineText({ sessions: 1, records: 2, topMuscle: 'Back' }, 'all')).toBe('1 session so far, 2 records. Most work went to back.');
  });

  it('words a prop for screen readers', () => {
    expect(mascotLabel('idle', 'magnifier')).toBe(`${MASCOT_NAME}, searching`);
    for (const p of MASCOT_PROPS) expect(MASCOT_PROP_COPY[p]).toBeTruthy();
  });
});

/** Every absolute x/y a path visits (enough for M/L/H/V/Q/T/A and their relative forms). */
function pathPoints(d: string): [number, number][] {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)/g) ?? [];
  const arity: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, Q: 4, T: 2, A: 7, Z: 0 };
  const pts: [number, number][] = [];
  let [x, y, sx, sy] = [0, 0, 0, 0];
  let cmd = '';
  for (let i = 0; i < tokens.length; ) {
    if (/[a-zA-Z]/.test(tokens[i]!)) {
      cmd = tokens[i++]!;
      if (cmd.toUpperCase() === 'Z') [x, y] = [sx, sy];
      continue;
    }
    const up = cmd.toUpperCase();
    const rel = cmd !== up;
    const a = tokens.slice(i, i + arity[up]!).map(Number);
    i += arity[up]!;
    if (up === 'H') x = rel ? x + a[0]! : a[0]!;
    else if (up === 'V') y = rel ? y + a[0]! : a[0]!;
    else {
      const [nx, ny] = up === 'A' ? [a[5]!, a[6]!] : [a[a.length - 2]!, a[a.length - 1]!];
      if (up === 'Q') pts.push(rel ? [x + a[0]!, y + a[1]!] : [a[0]!, a[1]!]);
      [x, y] = rel ? [x + nx, y + ny] : [nx, ny];
    }
    if (up === 'M') [sx, sy] = [x, y];
    pts.push([x, y]);
  }
  return pts;
}

/** Shapes that leave the width × 24 box (collected, not asserted one by one: thousands of poses). */
function outOfBox(shapes: MascotShape[], width: number): string[] {
  const bad: string[] = [];
  const out = (x: number, y: number) => !(x >= 0 && x <= width && y >= 0 && y <= 24);
  for (const s of shapes) {
    if (s.kind === 'rect') {
      if (out(s.x, s.y) || out(s.x + s.w, s.y + s.h)) bad.push(JSON.stringify(s));
    } else if (s.kind === 'circle') {
      if (out(s.cx - s.r, s.cy - s.r) || out(s.cx + s.r, s.cy + s.r)) bad.push(JSON.stringify(s));
    } else if (/NaN|undefined|Infinity/.test(s.d) || pathPoints(s.d).some(([x, y]) => out(x, y))) bad.push(s.d);
  }
  return bad;
}

describe('mascot poses', () => {
  const poses: MascotPose[] = [
    ...MASCOT_GAZES.map((gaze) => ({ gaze })),
    ...MASCOT_PROPS.flatMap((prop) => [{ prop }, { prop, beat: 1 as const }, { prop, gaze: 'left' as const }, { prop, side: 'left' as const, beat: 1 as const }]),
    ...MASCOT_GAZES.map((gaze) => ({ point: true, gaze })),
  ];

  it('draws every look, mood and pose inside its box, within the shape budget', () => {
    const bad: string[] = [];
    for (const style of MASCOT_STYLES)
      for (const mood of MASCOT_MOODS)
        for (const pose of poses) {
          const shapes = mascotShapes(style, mood, pose);
          const tag = `${style}/${mood}/${JSON.stringify(pose)}`;
          for (const b of outOfBox(shapes, mascotWidth(pose))) bad.push(`${tag}: ${b}`);
          // Budget (CHARACTER.md): face ≤ 5 shapes, hand ≤ 3, so ≤ 8 in all.
          if (shapes.length > 8 || shapes.length - mascotShapes(style, mood).length > 3) bad.push(`${tag}: ${shapes.length} shapes`);
        }
    expect(bad).toEqual([]);
  });

  it('widens the box only for a hand, on the side the eyes look', () => {
    expect(mascotWidth({})).toBe(24);
    expect(mascotWidth({ gaze: 'left' })).toBe(24);
    expect(mascotWidth({ prop: 'bulb' })).toBe(32);
    expect(mascotWidth({ point: true })).toBe(32);
    expect(mascotSide({ prop: 'bulb' })).toBe('right');
    expect(mascotSide({ prop: 'bulb', gaze: 'up-left' })).toBe('left');
    expect(mascotSide({ prop: 'bulb', gaze: 'left', side: 'right' })).toBe('right');
  });

  it('makes every gaze, prop and beat a different drawing', () => {
    for (const style of MASCOT_STYLES) {
      const gazes = new Set(MASCOT_GAZES.map((gaze) => JSON.stringify(mascotShapes(style, 'idle', { gaze }))));
      expect(gazes.size).toBe(MASCOT_GAZES.length);
      const props = new Set(MASCOT_PROPS.map((prop) => JSON.stringify(mascotShapes(style, 'idle', { prop }))));
      expect(props.size).toBe(MASCOT_PROPS.length);
      // Every prop an act uses has a second drawing to swap to.
      for (const name of MASCOT_ACT_NAMES) {
        const act = MASCOT_ACTS[name];
        if (!('prop' in act)) continue;
        expect(JSON.stringify(mascotShapes(style, 'idle', { prop: act.prop, beat: 1 }))).not.toBe(JSON.stringify(mascotShapes(style, 'idle', { prop: act.prop })));
      }
      // Mirroring moves the hand to the other side.
      expect(JSON.stringify(mascotShapes(style, 'idle', { prop: 'flag', side: 'left' }))).not.toBe(JSON.stringify(mascotShapes(style, 'idle', { prop: 'flag' })));
    }
  });

  it('ignores the gaze while asleep', () => {
    expect(mascotShapes('eyes', 'sleep', { gaze: 'left' })).toEqual(mascotShapes('eyes', 'sleep'));
  });

  it('keeps acts abrupt and short: 1–3 frames, each held long enough to see', () => {
    for (const name of MASCOT_ACT_NAMES) {
      const act = MASCOT_ACTS[name];
      expect(act.frames.length).toBeGreaterThanOrEqual(1);
      expect(act.frames.length).toBeLessThanOrEqual(3);
      for (const f of act.frames) {
        expect(f.holdMs).toBeGreaterThanOrEqual(150);
        expect(f.holdMs).toBeLessThanOrEqual(1000);
      }
      if (act.repeat !== 'loop') expect(act.repeat).toBeLessThanOrEqual(3);
    }
  });

  it('steps through an act, then holds its rest pose', () => {
    const search = MASCOT_ACTS.search;
    expect(mascotActStep(search, 0)).toEqual({ frame: { gaze: 'left', beat: 1 }, holdMs: 420 });
    expect(mascotActStep(search, 3).holdMs).toBe(420);
    expect(mascotActStep(search, 4)).toEqual({ frame: { gaze: 'right' }, holdMs: null });
    // Reduced motion jumps straight to rest.
    expect(mascotActStep(search, Infinity).holdMs).toBeNull();
    // Loops never end on their own.
    expect(mascotActStep(MASCOT_ACTS.draft, 1001).holdMs).toBe(260);
  });

  it('keeps the box and hand side steady through an act', () => {
    for (const name of MASCOT_ACT_NAMES) {
      const widths = new Set<number>();
      const sides = new Set<string>();
      for (const step of [0, 1, 2, 3, 4, 5, Infinity]) {
        const pic = mascotPicture({ mood: 'idle', act: name, step });
        widths.add(pic.width);
        if (pic.pose.prop) sides.add(mascotSide(pic.pose));
      }
      expect(widths.size).toBe(1);
      expect(sides.size).toBeLessThanOrEqual(1);
    }
    // Frames may override the mood (the bulb's "think" beat); the rest returns the caller's.
    expect(mascotPicture({ mood: 'happy', act: 'idea', step: 0 }).mood).toBe('think');
    expect(mascotPicture({ mood: 'happy', act: 'idea', step: Infinity })).toMatchObject({ mood: 'happy', pose: { prop: 'bulb', gaze: 'up-right' } });
    // Without an act, a beat only replaces resting moods, and a tap always winks.
    expect(mascotPicture({ mood: 'idle', beat: 'blink' }).mood).toBe('blink');
    expect(mascotPicture({ mood: 'happy', beat: 'blink' }).mood).toBe('happy');
    expect(mascotPicture({ mood: 'happy', beat: 'wink' }).mood).toBe('wink');
  });

  it('only blinks when posed (a glance would undo the gaze)', () => {
    expect(idleBeat(() => 0, { posed: true }).mood).toBe('blink');
  });

  it('picks the Ask working act by tool', () => {
    expect(askWorkingAct('search_exercises')).toBe('search');
    expect(askWorkingAct('propose_routine_change')).toBe('draft');
    expect(askWorkingAct('remember')).toBe('draft');
    expect(askWorkingAct('get_profile')).toBeNull();
    expect(askWorkingAct(null)).toBeNull();
  });
});

describe('faces for a lift and a report', () => {
  it('puts the fix first, then a new record, then a rise', () => {
    expect(liftFace({ hasFix: true, latestIsRecord: true, changeKg: 5 })).toEqual({ mood: 'idle', act: 'idea' });
    expect(liftFace({ hasFix: false, latestIsRecord: true, changeKg: null })).toEqual({ mood: 'excited' });
    expect(liftFace({ hasFix: false, latestIsRecord: false, changeKg: 2.5 })).toEqual({ mood: 'happy' });
    expect(liftFace({ hasFix: false, latestIsRecord: false, changeKg: -5 })).toEqual({ mood: 'idle' });
  });
  it('sleeps beside an empty report only', () => {
    expect(reportMood({ sessions: 0, records: 0 })).toBe('sleep');
    expect(reportMood({ sessions: 3, records: 1 })).toBe('excited');
  });
});
