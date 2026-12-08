/**
 * Incline's little character (docs/design/MASCOT.md). Pure geometry, so the
 * app (react-native-svg) and the web (plain SVG) draw the same shapes.
 *
 * - Icon-sized: drawn on a 24×24 box, shown at 20–28 px inside rows, never a
 *   card of its own.
 * - Abrupt, not animated: a mood change is a new drawing on the next frame.
 *   No tweening, no springs. Idle life is a short blink or glance
 *   (`idleBeat`), skipped under reduced motion.
 * - Four looks the person picks in Appearance (synced like the theme);
 *   `eyes` is the default, `off` shows the plain icon instead.
 * - Colors are roles, not hex: each surface maps them to its own tokens, so
 *   the body follows the person's accent and the eyes follow light/dark.
 */

/**
 * The character's name. The user picked it (Dec 2026) and may change it, so
 * every surface reads it from here: accessibility labels, the Appearance
 * picker and the few lines where the app speaks as the character.
 */
export const MASCOT_NAME = 'Tilt';

export const MASCOT_STYLES = ['eyes', 'pill', 'notch', 'wave'] as const;
export type MascotStyle = (typeof MASCOT_STYLES)[number];
export type MascotPref = MascotStyle | 'off';
export const DEFAULT_MASCOT: MascotPref = 'eyes';

export const MASCOT_STYLE_COPY: Record<MascotPref, { label: string; hint: string }> = {
  eyes: { label: 'Eyes', hint: 'Just a pair of eyes. The quietest.' },
  pill: { label: 'Pill', hint: 'A soft block in your accent color' },
  notch: { label: 'Notch', hint: 'A tiny incline with a face' },
  wave: { label: 'Squiggle', hint: 'The wavy line, awake' },
  off: { label: 'Off', hint: `Plain icons, no ${MASCOT_NAME}` },
};

/** Under the look picker (app Appearance, web Settings). */
export const MASCOT_ABOUT = `${MASCOT_NAME} shows up small on Home, Progress and in Ask, on empty screens, rest days and records. Tap it to say hi. Synced across your devices.`;

export function isMascotPref(v: unknown): v is MascotPref {
  return v === 'off' || (MASCOT_STYLES as readonly unknown[]).includes(v);
}

export const MASCOT_MOODS = [
  'idle',
  'blink',
  'glance',
  'think',
  'happy',
  'excited',
  'surprised',
  'focused',
  'wink',
  'concerned',
  'sleep',
] as const;
export type MascotMood = (typeof MASCOT_MOODS)[number];

/** What each mood is for, so callers pick by meaning (and screen readers get a word). */
export const MASCOT_MOOD_COPY: Record<MascotMood, string> = {
  idle: 'watching',
  blink: 'blinking',
  glance: 'glancing',
  think: 'thinking',
  happy: 'pleased',
  excited: 'celebrating',
  surprised: 'surprised',
  focused: 'focused',
  wink: 'winking',
  concerned: 'concerned',
  sleep: 'resting',
};

/** Color roles; each surface maps them to tokens. */
export type MascotPaint = 'ink' | 'body' | 'onBody' | 'spark' | 'muted';

export type MascotShape =
  | { kind: 'rect'; x: number; y: number; w: number; h: number; rx: number; fill: MascotPaint }
  | { kind: 'circle'; cx: number; cy: number; r: number; fill: MascotPaint }
  | { kind: 'path'; d: string; fill?: MascotPaint; stroke?: MascotPaint; width?: number };

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Two eyes centred on (x1, y) and (x2, y). `k` scales them for small bodies. */
function eyes(mood: MascotMood, x1: number, x2: number, y: number, paint: MascotPaint, k = 1): MascotShape[] {
  const w = 3 * k;
  const h = 7 * k;
  const line = (x: number): MascotShape => ({ kind: 'path', d: `M${r1(x - 2.5 * k)} ${r1(y)}h${r1(5 * k)}`, stroke: paint, width: 2 * k });
  const bar = (x: number, dx = 0, dy = 0, hh = h): MascotShape => ({ kind: 'rect', x: r1(x - w / 2 + dx), y: r1(y - hh / 2 + dy), w: r1(w), h: r1(hh), rx: r1(w / 2), fill: paint });
  const arc = (x: number): MascotShape => ({ kind: 'path', d: `M${r1(x - 3 * k)} ${r1(y + 1.5 * k)}l${r1(3 * k)} ${r1(-3 * k)}l${r1(3 * k)} ${r1(3 * k)}`, stroke: paint, width: 2 * k });
  switch (mood) {
    case 'blink':
    case 'sleep':
      return [line(x1), line(x2)];
    case 'glance':
      // Side look: shifted far enough to read at 20 px, slightly shorter.
      return [bar(x1, 3 * k, 0, 6 * k), bar(x2, 3 * k, 0, 6 * k)];
    case 'think':
      // Looking up and away, eyes narrowed: reads as "working on it".
      return [bar(x1, 2 * k, -2.5 * k, 4.5 * k), bar(x2, 2 * k, -2.5 * k, 4.5 * k)];
    case 'happy':
    case 'excited':
      return [arc(x1), arc(x2)];
    case 'surprised':
      return [
        { kind: 'circle', cx: x1, cy: y, r: r1(2.6 * k), fill: paint },
        { kind: 'circle', cx: x2, cy: y, r: r1(2.6 * k), fill: paint },
      ];
    case 'focused':
      return [bar(x1, 0, 0.5 * k, 3 * k), bar(x2, 0, 0.5 * k, 3 * k)];
    case 'wink':
      return [bar(x1), line(x2)];
    case 'concerned':
      return [
        bar(x1, 0, 1 * k, 5 * k),
        bar(x2, 0, 1 * k, 5 * k),
        { kind: 'path', d: `M${r1(x1 - 2.5 * k)} ${r1(y - 3.5 * k)}l${r1(4 * k)} ${r1(-1.5 * k)}`, stroke: paint, width: 1.6 * k },
        { kind: 'path', d: `M${r1(x2 + 2.5 * k)} ${r1(y - 3.5 * k)}l${r1(-4 * k)} ${r1(-1.5 * k)}`, stroke: paint, width: 1.6 * k },
      ];
    default:
      return [bar(x1), bar(x2)];
  }
}

const SPARKS: MascotShape = { kind: 'path', d: 'M2.5 3.5l2 2M21.5 3.5l-2 2M12 0.8v2.2', stroke: 'spark', width: 1.8 };
const ZED: MascotShape = { kind: 'path', d: 'M18.5 2.5h3.5l-3.5 3.5h3.5', stroke: 'muted', width: 1.3 };

function extras(mood: MascotMood): MascotShape[] {
  if (mood === 'excited') return [SPARKS];
  if (mood === 'sleep') return [ZED];
  return [];
}

/** The shapes for one look and mood on a 24×24 box, back to front. */
export function mascotShapes(style: MascotStyle, mood: MascotMood): MascotShape[] {
  switch (style) {
    case 'eyes':
      return [...eyes(mood, 8.5, 15.5, 12, 'ink'), ...extras(mood)];
    case 'pill': {
      // Grows on a record, slumps when asleep.
      const body: MascotShape =
        mood === 'excited'
          ? { kind: 'rect', x: 3, y: 3, w: 18, h: 19, rx: 6.5, fill: 'body' }
          : mood === 'sleep'
            ? { kind: 'rect', x: 4, y: 9, w: 16, h: 13, rx: 6, fill: 'body' }
            : { kind: 'rect', x: 4, y: 5, w: 16, h: 17, rx: 6, fill: 'body' };
      const ey = mood === 'sleep' ? 15 : 13;
      return [body, ...eyes(mood, 9.5, 14.5, ey, 'onBody', 0.8), ...extras(mood)];
    }
    case 'notch': {
      // A small incline: steeper on a record, flatter at rest.
      const top = mood === 'excited' ? 4 : mood === 'sleep' ? 13 : mood === 'concerned' ? 10 : 7;
      return [{ kind: 'path', d: `M2.5 21.5H21.5V${top}Z`, fill: 'body' }, ...eyes(mood, 14.8, 18.8, mood === 'sleep' ? 18.5 : 17, 'onBody', 0.75), ...extras(mood)];
    }
    case 'wave': {
      // The wavy divider with a face: taller on a record, nearly flat asleep.
      const amp: Record<MascotMood, number> = { idle: 2.5, blink: 2.5, glance: 2.5, think: 3, happy: 4, excited: 6, surprised: 4.5, focused: 1.5, wink: 3, concerned: 1, sleep: 0.5 };
      const a = amp[mood];
      return [{ kind: 'path', d: `M1.5 18q3.5 ${-a} 7 0t7 0t7 0`, stroke: 'body', width: 2.4 }, ...eyes(mood, 9, 15, 9.5, 'ink', 0.9), ...extras(mood)];
    }
  }
}

// ------------------------------------------------------------- idle life

/** Moods that get a blink or glance now and then; others hold still. */
export function isRestingMood(mood: MascotMood): boolean {
  return mood === 'idle' || mood === 'think';
}

/**
 * The next idle beat: how long to wait, which brief mood to show, and for
 * how long. Blinks are short (≈150 ms), glances about a second, waits 3–7 s.
 * `rand` is injectable for tests.
 */
export function idleBeat(rand: () => number = Math.random): { waitMs: number; mood: MascotMood; holdMs: number } {
  const waitMs = Math.round(3000 + rand() * 4000);
  const glance = rand() < 0.3;
  return glance ? { waitMs, mood: 'glance', holdMs: 900 } : { waitMs, mood: 'blink', holdMs: 150 };
}

// ------------------------------------------------- mood by meaning

/**
 * Streak lengths worth a cheer: every 4th week (a month of showing up).
 * Shared so Home (app) and the dashboard (web) celebrate the same weeks.
 */
export function isStreakMilestone(weeks: number): boolean {
  return weeks >= 4 && weeks % 4 === 0;
}

/**
 * The greeting face (Home in the app, the dashboard on web): excited on a
 * streak milestone, happy once the weekly goal is met, otherwise watching.
 * Rest days are handled by the caller (it sleeps on the Today card instead).
 */
export function greetingMood(input: { streakWeeks: number; weekSessions: number; weeklyGoal: number }): MascotMood {
  if (isStreakMilestone(input.streakWeeks)) return 'excited';
  if (input.weeklyGoal > 0 && input.weekSessions >= input.weeklyGoal) return 'happy';
  return 'idle';
}

/**
 * The face beside a period summary (Progress headline): excited when the
 * period has records, happy when volume is up, otherwise watching. A dip in
 * volume isn't "something went wrong", so it never turns concerned here.
 */
export function periodMood(input: { sessions: number; records: number; volumeDeltaPct?: number | null }): MascotMood {
  if (input.sessions === 0) return 'idle';
  if (input.records > 0) return 'excited';
  if ((input.volumeDeltaPct ?? 0) >= 5) return 'happy';
  return 'idle';
}

/** Milestones: excited when every one is unlocked, happy once any is. */
export function milestonesMood(unlocked: number, total: number): MascotMood {
  if (total > 0 && unlocked >= total) return 'excited';
  return unlocked > 0 ? 'happy' : 'idle';
}

/** Screen-reader name for a tappable face: "Tilt, watching". */
export function mascotLabel(mood: MascotMood): string {
  return `${MASCOT_NAME}, ${MASCOT_MOOD_COPY[mood]}`;
}

/** One tap reaction, so poking it feels alive without a menu. */
export const TAP_MOOD: MascotMood = 'wink';
export const TAP_HOLD_MS = 700;
