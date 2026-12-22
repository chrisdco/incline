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
  | { kind: 'circle'; cx: number; cy: number; r: number; fill?: MascotPaint; stroke?: MascotPaint; width?: number }
  | { kind: 'path'; d: string; fill?: MascotPaint; stroke?: MascotPaint; width?: number };

const r1 = (n: number) => Math.round(n * 10) / 10;

// ------------------------------------------------ gaze, pointing, props

/**
 * Where the eyes look. Tilt beside a number looks at the number; above a
 * button, down at it. Center is the default face.
 */
export const MASCOT_GAZES = ['center', 'up', 'down', 'left', 'right', 'up-left', 'up-right', 'down-left', 'down-right'] as const;
export type MascotGaze = (typeof MASCOT_GAZES)[number];

/** Unit direction per gaze (y down). Diagonals are shorter so eyes stay inside a body. */
const GAZE_DIR: Record<MascotGaze, readonly [number, number]> = {
  center: [0, 0],
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
  'up-left': [-0.8, -0.8],
  'up-right': [0.8, -0.8],
  'down-left': [-0.8, 0.8],
  'down-right': [0.8, 0.8],
};

/**
 * Things Tilt can hold, one at a time, at the face's edge. Tools for what
 * the screen is doing, never gym equipment (CHARACTER.md, constraint 1).
 */
export const MASCOT_PROPS = ['magnifier', 'pencil', 'bulb', 'flag', 'envelope', 'camera', 'wrench', 'ruler', 'mug'] as const;
export type MascotProp = (typeof MASCOT_PROPS)[number];

/** What each prop says, for screen readers ("Tilt, searching"). */
export const MASCOT_PROP_COPY: Record<MascotProp, string> = {
  magnifier: 'searching',
  pencil: 'writing',
  bulb: 'with an idea',
  flag: 'with a flag',
  envelope: 'with a note',
  camera: 'with a camera',
  wrench: 'fixing something',
  ruler: 'measuring',
  mug: 'taking it easy',
};

/**
 * A still pose on top of a mood. `prop` and `point` are the hand: a pose has
 * at most one of them. Either widens the box from 24 to 32 units on the
 * hand's side (`side`, default: the side the eyes look to, else right).
 */
export type MascotPose = {
  gaze?: MascotGaze;
  prop?: MascotProp;
  /** A short arm toward `side`, tilted by the gaze: a "look here" hint, only where gaze alone isn't enough. */
  point?: boolean;
  side?: 'left' | 'right';
  /** The prop's second drawing (lens raised, pencil lifted, bulb off, flag half-way…). Acts set it. */
  beat?: 0 | 1;
};

export const MASCOT_BOX = 24;
/** Box width when the pose has a hand (prop or point): 8 units of room beside the face. */
export const MASCOT_WIDE_BOX = 32;

export function mascotWidth(pose?: MascotPose | null): number {
  return pose?.prop || pose?.point ? MASCOT_WIDE_BOX : MASCOT_BOX;
}

export function mascotSide(pose?: MascotPose | null): 'left' | 'right' {
  if (pose?.side) return pose.side;
  return pose?.gaze && GAZE_DIR[pose.gaze][0] < 0 ? 'left' : 'right';
}

/** Two eyes centred on (x1, y) and (x2, y). `k` scales them for small bodies; `g` is the gaze. */
function eyes(mood: MascotMood, x1: number, x2: number, y: number, paint: MascotPaint, k = 1, g: readonly [number, number] | null = null): MascotShape[] {
  const w = 3 * k;
  const h = 7 * k;
  const gx = g ? g[0] * 2.8 * k : 0;
  const gy = g ? g[1] * 2.2 * k : 0;
  const looking = gx !== 0 || gy !== 0;
  /** A mood's own eye offset, replaced by the gaze when there is one. */
  const off = (dx: number, dy: number): [number, number] => (looking ? [gx, gy] : [dx, dy]);
  const line = (x: number, dx = 0, dy = 0): MascotShape => ({ kind: 'path', d: `M${r1(x - 2.5 * k + dx)} ${r1(y + dy)}h${r1(5 * k)}`, stroke: paint, width: 2 * k });
  const bar = (x: number, dx = 0, dy = 0, hh = h): MascotShape => ({ kind: 'rect', x: r1(x - w / 2 + dx), y: r1(y - hh / 2 + dy), w: r1(w), h: r1(hh), rx: r1(w / 2), fill: paint });
  const arc = (x: number): MascotShape => ({ kind: 'path', d: `M${r1(x - 3 * k + gx)} ${r1(y + 1.5 * k + gy)}l${r1(3 * k)} ${r1(-3 * k)}l${r1(3 * k)} ${r1(3 * k)}`, stroke: paint, width: 2 * k });
  switch (mood) {
    case 'sleep':
      return [line(x1), line(x2)];
    case 'blink':
      return [line(x1, gx, gy), line(x2, gx, gy)];
    case 'glance':
      // Side look: shifted far enough to read at 20 px, slightly shorter.
      return [bar(x1, ...off(3 * k, 0), 6 * k), bar(x2, ...off(3 * k, 0), 6 * k)];
    case 'think':
      // Looking up and away, eyes narrowed: reads as "working on it".
      return [bar(x1, ...off(2 * k, -2.5 * k), 4.5 * k), bar(x2, ...off(2 * k, -2.5 * k), 4.5 * k)];
    case 'happy':
    case 'excited':
      return [arc(x1), arc(x2)];
    case 'surprised':
      return [
        { kind: 'circle', cx: r1(x1 + gx), cy: r1(y + gy), r: r1(2.6 * k), fill: paint },
        { kind: 'circle', cx: r1(x2 + gx), cy: r1(y + gy), r: r1(2.6 * k), fill: paint },
      ];
    case 'focused':
      return [bar(x1, ...off(0, 0.5 * k), 3 * k), bar(x2, ...off(0, 0.5 * k), 3 * k)];
    case 'wink':
      return [bar(x1, gx, gy, looking ? 6 * k : h), line(x2, gx, gy)];
    case 'concerned':
      return [
        bar(x1, gx, 1 * k + gy * 0.6, 5 * k),
        bar(x2, gx, 1 * k + gy * 0.6, 5 * k),
        { kind: 'path', d: `M${r1(x1 - 2.5 * k)} ${r1(y - 3.5 * k)}l${r1(4 * k)} ${r1(-1.5 * k)}`, stroke: paint, width: 1.6 * k },
        { kind: 'path', d: `M${r1(x2 + 2.5 * k)} ${r1(y - 3.5 * k)}l${r1(-4 * k)} ${r1(-1.5 * k)}`, stroke: paint, width: 1.6 * k },
      ];
    default: {
      if (!looking) return [bar(x1), bar(x2)];
      // Sideways the eyes close up toward the look and the leading eye stays
      // taller (a turned head); up or down both shorten. Translating alone
      // reads as "placed off-centre" on the bare look, not "looking".
      const lead = gx > 0 ? 2 : gx < 0 ? 1 : 0;
      const hx = (i: 1 | 2) => (lead === 0 ? 5.5 * k : lead === i ? 6.5 * k : 4.8 * k);
      const sx = (i: 1 | 2) => (lead === 0 ? gx : gx * ((i === 1) === gx > 0 ? 1.35 : 0.65));
      return [bar(x1, sx(1), gy, hx(1)), bar(x2, sx(2), gy, hx(2))];
    }
  }
}

const SPARKS: MascotShape = { kind: 'path', d: 'M2.5 3.5l2 2M21.5 3.5l-2 2M12 0.8v2.2', stroke: 'spark', width: 1.8 };
const ZED: MascotShape = { kind: 'path', d: 'M18.5 2.5h3.5l-3.5 3.5h3.5', stroke: 'muted', width: 1.3 };

function extras(mood: MascotMood): MascotShape[] {
  if (mood === 'excited') return [SPARKS];
  if (mood === 'sleep') return [ZED];
  return [];
}

/** The face alone on the 24 box. */
function face(style: MascotStyle, mood: MascotMood, g: readonly [number, number] | null): MascotShape[] {
  switch (style) {
    case 'eyes':
      return [...eyes(mood, 8.5, 15.5, 12, 'ink', 1, g), ...extras(mood)];
    case 'pill': {
      // Grows on a record, slumps when asleep.
      const body: MascotShape =
        mood === 'excited'
          ? { kind: 'rect', x: 3, y: 3, w: 18, h: 19, rx: 6.5, fill: 'body' }
          : mood === 'sleep'
            ? { kind: 'rect', x: 4, y: 9, w: 16, h: 13, rx: 6, fill: 'body' }
            : { kind: 'rect', x: 4, y: 5, w: 16, h: 17, rx: 6, fill: 'body' };
      const ey = mood === 'sleep' ? 15 : 13;
      return [body, ...eyes(mood, 9.5, 14.5, ey, 'onBody', 0.8, g), ...extras(mood)];
    }
    case 'notch': {
      // A small incline: steeper on a record, flatter at rest.
      const top = mood === 'excited' ? 4 : mood === 'sleep' ? 13 : mood === 'concerned' ? 10 : 7;
      return [{ kind: 'path', d: `M2.5 21.5H21.5V${top}Z`, fill: 'body' }, ...eyes(mood, 14.8, 18.8, mood === 'sleep' ? 18.5 : 17, 'onBody', 0.75, g), ...extras(mood)];
    }
    case 'wave': {
      // The wavy divider with a face: taller on a record, nearly flat asleep.
      const amp: Record<MascotMood, number> = { idle: 2.5, blink: 2.5, glance: 2.5, think: 3, happy: 4, excited: 6, surprised: 4.5, focused: 1.5, wink: 3, concerned: 1, sleep: 0.5 };
      const a = amp[mood];
      return [{ kind: 'path', d: `M1.5 18q3.5 ${-a} 7 0t7 0t7 0`, stroke: 'body', width: 2.4 }, ...eyes(mood, 9, 15, 9.5, 'ink', 0.9, g), ...extras(mood)];
    }
  }
}

// Hands are drawn for the right side (x 18–32 on the wide box) and mirrored for the left.

/** Where an arm leaves each look's face, and its paint (the body where there is one). */
const ARM: Record<MascotStyle, { x: number; y: number; paint: MascotPaint }> = {
  eyes: { x: 19.5, y: 12.5, paint: 'ink' },
  pill: { x: 19.5, y: 15, paint: 'body' },
  notch: { x: 21.5, y: 15, paint: 'body' },
  wave: { x: 22, y: 15.5, paint: 'body' },
};

/** A short arm ending in a pointed tip (a dot read as a lollipop at 24 px). */
function arm(style: MascotStyle, tilt: number): MascotShape[] {
  const { x, y, paint } = ARM[style];
  const ex = 27.5;
  const ey = Math.min(20.5, Math.max(4, y + tilt * 5));
  const len = Math.hypot(ex - x, ey - y);
  const [ux, uy] = [(ex - x) / len, (ey - y) / len];
  const tip = `${r1(ex + ux * 2.6)} ${r1(ey + uy * 2.6)}`;
  const l = `${r1(ex - uy * 2)} ${r1(ey + ux * 2)}`;
  const rt = `${r1(ex + uy * 2)} ${r1(ey - ux * 2)}`;
  return [
    { kind: 'path', d: `M${x} ${y}L${r1(ex)} ${r1(ey)}`, stroke: paint, width: 2 },
    { kind: 'path', d: `M${tip}L${l}L${rt}Z`, fill: paint, stroke: paint, width: 1 },
  ];
}

/** A wrench held at (21, 19.5), handle along `deg`, open jaw at the far end. */
function wrench(deg: number): MascotShape[] {
  const a = (deg * Math.PI) / 180;
  const [hx, hy, len, rad] = [21, 19.5, 6, 2.9];
  const cx = hx + Math.cos(a) * (len + 2.6);
  const cy = hy + Math.sin(a) * (len + 2.6);
  const at = (d: number) => `${r1(cx + rad * Math.cos(a + (d * Math.PI) / 180))} ${r1(cy + rad * Math.sin(a + (d * Math.PI) / 180))}`;
  return [
    { kind: 'path', d: `M${hx} ${hy}L${r1(hx + Math.cos(a) * len)} ${r1(hy + Math.sin(a) * len)}`, stroke: 'ink', width: 2.4 },
    { kind: 'path', d: `M${at(40)}A${rad} ${rad} 0 1 1 ${at(-40)}`, stroke: 'ink', width: 2.2 },
  ];
}

function propShapes(prop: MascotProp, beat: 0 | 1): MascotShape[] {
  switch (prop) {
    case 'magnifier': {
      const up = beat ? -3.5 : 0;
      return [
        { kind: 'circle', cx: 26.5, cy: r1(10.5 + up), r: 3.4, stroke: 'ink', width: 1.9 },
        { kind: 'path', d: `M24.1 ${r1(13.1 + up)}l-3.1 3.5`, stroke: 'ink', width: 2.4 },
      ];
    }
    case 'pencil': {
      const [dx, dy] = beat ? [0.8, -2.6] : [0, 0];
      return [
        { kind: 'path', d: `M${r1(22.4 + dx)} ${r1(17.8 + dy)}L${r1(29.4 + dx)} ${r1(8.4 + dy)}`, stroke: 'spark', width: 3.2 },
        { kind: 'path', d: `M${r1(21.9 + dx)} ${r1(18.6 + dy)}l-1.2 1.6`, stroke: 'ink', width: 1.8 },
      ];
    }
    case 'bulb':
      return beat
        ? [
            { kind: 'circle', cx: 27, cy: 10, r: 3.5, stroke: 'muted', width: 1.5 },
            { kind: 'path', d: 'M25.4 15.6h3.2M25.9 17.6h2.2', stroke: 'ink', width: 1.5 },
          ]
        : [
            { kind: 'circle', cx: 27, cy: 10, r: 3.8, fill: 'spark' },
            { kind: 'path', d: 'M25.4 15.6h3.2M25.9 17.6h2.2', stroke: 'ink', width: 1.5 },
            { kind: 'path', d: 'M27 4.2V2.6M30.8 6l.9-.9M23.2 6l-.9-.9', stroke: 'spark', width: 1.4 },
          ];
    case 'flag': {
      const down = beat ? 7 : 0;
      return [
        { kind: 'path', d: 'M23 21.5V3.5', stroke: 'ink', width: 1.6 },
        { kind: 'path', d: `M23.8 ${r1(3.8 + down)}l7 3.2l-7 3.2Z`, fill: 'body' },
      ];
    }
    case 'envelope':
    {
      const shapes: MascotShape[] = [
        { kind: 'path', d: 'M20.5 9.5h10v8.5h-10Z', fill: 'onBody', stroke: 'ink', width: 1.5 },
        { kind: 'path', d: 'M20.8 9.9l4.7 4l4.7-4', stroke: 'ink', width: 1.5 },
      ];
      // Beat: the "new" dot, like an unread badge.
      if (beat) shapes.push({ kind: 'circle', cx: 30, cy: 8.5, r: 2, fill: 'spark' });
      return shapes;
    }
    case 'camera': {
      const shapes: MascotShape[] = [
        { kind: 'path', d: 'M20.5 10.5h2.5l1.3-2.2h3.4l1.3 2.2h2.5v8.5h-11Z', fill: 'ink' },
        { kind: 'circle', cx: 26, cy: 14.7, r: 2.4, fill: 'onBody' },
      ];
      if (beat) shapes.push({ kind: 'path', d: 'M30.2 6l1.2-1.4M26 5.4V3.4M21.8 6l-1.2-1.4', stroke: 'spark', width: 1.4 });
      return shapes;
    }
    case 'wrench':
      return wrench(beat ? -20 : -50);
    case 'ruler':
      return [
        { kind: 'rect', x: 22, y: 6, w: 5.5, h: 14, rx: 1, fill: 'spark' },
        { kind: 'path', d: 'M22.5 9h2M22.5 11.7h3M22.5 14.4h2M22.5 17.1h3', stroke: 'onBody', width: 1.2 },
      ];
    case 'mug':
      return [
        { kind: 'path', d: 'M21.5 11.5h6.5v5q0 2.5-2.5 2.5h-1.5q-2.5 0-2.5-2.5Z', fill: 'ink' },
        { kind: 'path', d: 'M28 12.8h1.1q1.6 0 1.6 1.6t-1.6 1.6H28', stroke: 'ink', width: 1.4 },
        { kind: 'path', d: beat ? 'M23.6 9.6q1.1-1.4 0-2.8t0-2.8M26.2 9.6q1.1-1.4 0-2.8t0-2.8' : 'M23.6 9.6q-1.1-1.4 0-2.8t0-2.8M26.2 9.6q-1.1-1.4 0-2.8t0-2.8', stroke: 'muted', width: 1.2 },
      ];
  }
}

// Path data is moved, not wrapped in a transform, so each surface keeps one flat list of shapes.
const ARITY: Record<string, number> = { M: 2, L: 2, H: 1, V: 0, Q: 4, T: 2, C: 6, S: 4, A: 7, Z: 0 };

/** Maps x through `x * sx + tx` (relative x by `sx` only); y is untouched. Arcs flip their sweep when mirrored. */
function shiftPath(d: string, sx: 1 | -1, tx: number): string {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)/g) ?? [];
  let out = '';
  let cmd = '';
  let i = 0;
  while (i < tokens.length) {
    const t = tokens[i]!;
    if (/[a-zA-Z]/.test(t)) {
      cmd = t;
      out += t;
      i++;
      continue;
    }
    const up = cmd.toUpperCase();
    const rel = cmd !== up;
    const n = up === 'V' ? 1 : ARITY[up]!;
    const args = tokens.slice(i, i + n).map(Number);
    i += n;
    const x = (v: number) => (rel ? sx * v : sx * v + tx);
    if (up === 'H') args[0] = x(args[0]!);
    else if (up === 'A') {
      if (sx < 0) args[4] = 1 - args[4]!;
      args[5] = x(args[5]!);
    } else if (up !== 'V') for (let j = 0; j < n; j += 2) args[j] = x(args[j]!);
    out += args.map((v) => r1(v)).join(' ') + ' ';
  }
  return out.trim().replace(/ ([a-zA-Z])/g, '$1');
}

function moveShape(s: MascotShape, sx: 1 | -1, tx: number): MascotShape {
  if (s.kind === 'rect') return { ...s, x: r1(sx > 0 ? s.x + tx : tx - s.x - s.w) };
  if (s.kind === 'circle') return { ...s, cx: r1(sx * s.cx + tx) };
  return { ...s, d: shiftPath(s.d, sx, tx) };
}

/**
 * The shapes for one look, mood and pose, back to front, on a box
 * `width` × 24 (`mascotWidth(pose)` unless an act holds it wider).
 */
export function mascotShapes(style: MascotStyle, mood: MascotMood, pose: MascotPose = {}, width = mascotWidth(pose)): MascotShape[] {
  const g = pose.gaze && pose.gaze !== 'center' && mood !== 'sleep' ? GAZE_DIR[pose.gaze] : null;
  const head = face(style, mood, g);
  if (width <= MASCOT_BOX) return head;
  const held = pose.prop ? propShapes(pose.prop, pose.beat ?? 0) : pose.point ? arm(style, pose.gaze ? GAZE_DIR[pose.gaze][1] : 0) : [];
  // The bare look has no edge to hold things at: bring props in to the eyes.
  const hand = style === 'eyes' && pose.prop ? held.map((s) => moveShape(s, 1, -2)) : held;
  if (mascotSide(pose) === 'right') return [...head, ...hand];
  return [...head.map((s) => moveShape(s, 1, width - MASCOT_BOX)), ...hand.map((s) => moveShape(s, -1, width))];
}

// ------------------------------------------------------------- acts

/**
 * Moving poses: 2–3 drawings swapped abruptly (never tweened), each held
 * for `holdMs`. An act plays `repeat` times (or loops while its state lasts,
 * like drafting) and then holds `rest`. Reduced motion shows `rest` at once.
 * Frames only set what changes; the caller's mood and gaze fill the rest.
 */
export type MascotFrame = Pick<MascotPose, 'gaze' | 'point' | 'beat'> & { mood?: MascotMood; holdMs: number };
export type MascotAct = {
  prop?: MascotProp;
  frames: readonly MascotFrame[];
  repeat: number | 'loop';
  rest: Omit<MascotFrame, 'holdMs'>;
};

export const MASCOT_ACTS = {
  /** Eyes dart left and right, the lens hops with them: looking for something. */
  search: {
    prop: 'magnifier',
    frames: [
      { gaze: 'left', beat: 1, holdMs: 420 },
      { gaze: 'right', holdMs: 420 },
    ],
    repeat: 2,
    rest: { gaze: 'right' },
  },
  /** The pencil taps the page while something is being written (loops while drafting). */
  draft: {
    prop: 'pencil',
    frames: [
      { gaze: 'down-right', beat: 1, holdMs: 260 },
      { gaze: 'down-right', holdMs: 260 },
    ],
    repeat: 'loop',
    rest: { gaze: 'down-right' },
  },
  /** Thinking with the bulb off, then it flicks on and Tilt looks up at it. */
  idea: {
    prop: 'bulb',
    frames: [{ mood: 'think', beat: 1, holdMs: 700 }],
    repeat: 1,
    rest: { gaze: 'up-right' },
  },
  /** The flag goes up: something finished. */
  cheer: {
    prop: 'flag',
    frames: [{ beat: 1, holdMs: 450 }],
    repeat: 1,
    rest: { gaze: 'up-right' },
  },
  /** One snap: Tilt blinks at the flash. */
  snap: {
    prop: 'camera',
    frames: [
      { gaze: 'right', holdMs: 600 },
      { mood: 'blink', beat: 1, holdMs: 180 },
    ],
    repeat: 1,
    rest: {},
  },
  /** A few turns of the wrench: something is being fixed. */
  fix: {
    prop: 'wrench',
    frames: [
      { gaze: 'right', holdMs: 300 },
      { gaze: 'right', beat: 1, holdMs: 300 },
    ],
    repeat: 3,
    rest: { gaze: 'right' },
  },
  /** The flap lifts: a note is waiting. */
  mail: {
    prop: 'envelope',
    frames: [{ holdMs: 500 }],
    repeat: 1,
    rest: { beat: 1 },
  },
  /** Looks first, then reaches out: "look here". The caller's gaze sets the direction. */
  point: {
    frames: [{ holdMs: 500 }],
    repeat: 1,
    rest: { point: true },
  },
} as const satisfies Record<string, MascotAct>;
export type MascotActName = keyof typeof MASCOT_ACTS;
export const MASCOT_ACT_NAMES = Object.keys(MASCOT_ACTS) as MascotActName[];

/** Step `step` of an act: the frame to draw and how long to hold it (null = done, holding `rest`). */
export function mascotActStep(act: MascotAct, step: number): { frame: Omit<MascotFrame, 'holdMs'>; holdMs: number | null } {
  const n = act.frames.length;
  if (!Number.isFinite(step) || step < 0 || (act.repeat !== 'loop' && step >= n * act.repeat)) return { frame: act.rest, holdMs: null };
  const { holdMs, ...frame } = act.frames[step % n]!;
  return { frame, holdMs };
}

/**
 * Everything a renderer needs for one moment: the mood and pose to draw, the
 * box width (constant through an act, so layout never jumps), and how long
 * to hold before the next step (null when there is no next step).
 * `beat` is an idle or tap mood; it only replaces resting moods (or winks).
 */
export function mascotPicture(input: {
  mood: MascotMood;
  pose?: MascotPose | null;
  act?: MascotActName | null;
  /** Act step; pass Infinity under reduced motion to show the rest pose. */
  step?: number;
  beat?: MascotMood | null;
}): { mood: MascotMood; pose: MascotPose; width: number; holdMs: number | null } {
  const base = input.pose ?? {};
  const beatMood = input.beat && (input.beat === TAP_MOOD || isRestingMood(input.mood)) ? input.beat : null;
  if (!input.act) return { mood: beatMood ?? input.mood, pose: base, width: mascotWidth(base), holdMs: null };
  const act: MascotAct = MASCOT_ACTS[input.act];
  const { frame, holdMs } = mascotActStep(act, input.step ?? 0);
  const { mood: frameMood, ...framePose } = frame;
  const pose: MascotPose = { ...base, ...(act.prop ? { prop: act.prop } : {}), ...framePose };
  const hands = act.prop || base.prop || base.point || act.rest.point || act.frames.some((f) => f.point);
  // The side stays put through an act unless the caller lets the gaze lead it.
  if (!pose.side && !base.side && act.prop) pose.side = mascotSide({ gaze: act.rest.gaze ?? base.gaze });
  return { mood: frameMood ?? beatMood ?? input.mood, pose, width: hands ? MASCOT_WIDE_BOX : MASCOT_BOX, holdMs };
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
export function idleBeat(rand: () => number = Math.random, opts: { posed?: boolean } = {}): { waitMs: number; mood: MascotMood; holdMs: number } {
  const waitMs = Math.round(3000 + rand() * 4000);
  // A posed face is already looking somewhere: it only blinks.
  const glance = rand() < 0.3 && !opts.posed;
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

/**
 * The face beside one lift's progress: an idea when there is a fix to look at,
 * excited when the latest session set a record, happy when the best is up,
 * otherwise watching. A dip never worries it: that is the coaching line's job.
 */
export function liftFace(input: { hasFix: boolean; latestIsRecord: boolean; changeKg: number | null }): { mood: MascotMood; act?: MascotActName } {
  if (input.hasFix) return { mood: 'idle', act: 'idea' };
  if (input.latestIsRecord) return { mood: 'excited' };
  return { mood: (input.changeKg ?? 0) > 0 ? 'happy' : 'idle' };
}

/** A report for a finished stretch: asleep beside an empty one, else the period's face. */
export function reportMood(input: Parameters<typeof periodMood>[0]): MascotMood {
  return input.sessions === 0 ? 'sleep' : periodMood(input);
}

/** Milestones: excited when every one is unlocked, happy once any is. */
export function milestonesMood(unlocked: number, total: number): MascotMood {
  if (total > 0 && unlocked >= total) return 'excited';
  return unlocked > 0 ? 'happy' : 'idle';
}

/** Screen-reader name for a tappable face: "Tilt, watching", or "Tilt, searching" with a prop. */
export function mascotLabel(mood: MascotMood, prop?: MascotProp | null): string {
  return `${MASCOT_NAME}, ${prop ? MASCOT_PROP_COPY[prop] : MASCOT_MOOD_COPY[mood]}`;
}

/**
 * Ask's working line: which act fits the tool that's running. Searching
 * tools get the magnifier, drafting tools the pencil; anything else thinks.
 * Shared so the app and web Ask show the same thing for the same tool.
 */
export function askWorkingAct(tool: string | null | undefined): MascotActName | null {
  if (!tool) return null;
  if (tool === 'search_exercises' || tool === 'get_progression_review') return 'search';
  if (tool.startsWith('propose_') || tool.startsWith('edit_') || tool.startsWith('create_') || tool === 'remember') return 'draft';
  return null;
}

/** One tap reaction, so poking it feels alive without a menu. */
export const TAP_MOOD: MascotMood = 'wink';
export const TAP_HOLD_MS = 700;
