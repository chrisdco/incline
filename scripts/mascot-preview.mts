/**
 * Renders the character (src/contracts/visual/mascot.ts) in light and dark,
 * at 48 px and real size (24 px), into one HTML page:
 *   1. every look × mood,
 *   2. every gaze (idle and happy),
 *   3. every prop (still) and pointing, per look,
 *   4. every act, frame by frame, then its rest pose.
 * Run it after any change to the geometry and look at the 24 px rows: that's
 * where weak moods, gazes and props show up (MASCOT.md → "Checking a change").
 *
 *   node --experimental-strip-types scripts/mascot-preview.mts [out.html]
 *
 * Open the file in a browser (or serve its folder for the Claude browser pane).
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  MASCOT_ACT_NAMES,
  MASCOT_ACTS,
  MASCOT_GAZES,
  MASCOT_MOODS,
  MASCOT_PROPS,
  MASCOT_STYLES,
  mascotPicture,
  mascotShapes,
  mascotWidth,
  type MascotMood,
  type MascotPaint,
  type MascotPose,
  type MascotShape,
  type MascotStyle,
} from '../src/contracts/visual/mascot.ts';

// Classic teal accent; NATIVE_NEUTRALS for ink/background (src/styles/tokens.ts).
const THEMES: Record<'light' | 'dark', Record<MascotPaint | 'bg', string>> = {
  light: { ink: '#09090b', body: '#0d9488', onBody: '#f5f5f7', spark: '#F59E0B', muted: '#65656f', bg: '#f5f5f7' },
  dark: { ink: '#fafafa', body: '#2dd4bf', onBody: '#111113', spark: '#FBBF24', muted: '#9e9ea8', bg: '#111113' },
};

function svg(shapes: MascotShape[], p: Record<MascotPaint, string>, size: number, width = 24): string {
  const body = shapes
    .map((s) =>
      s.kind === 'rect'
        ? `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" rx="${s.rx}" fill="${p[s.fill]}"/>`
        : s.kind === 'circle'
          ? `<circle cx="${s.cx}" cy="${s.cy}" r="${s.r}" fill="${s.fill ? p[s.fill] : 'none'}" stroke="${s.stroke ? p[s.stroke] : 'none'}" stroke-width="${s.width ?? 0}"/>`
          : `<path d="${s.d}" fill="${s.fill ? p[s.fill] : 'none'}" stroke="${s.stroke ? p[s.stroke] : 'none'}" stroke-width="${s.width ?? 0}" stroke-linecap="round" stroke-linejoin="round"/>`,
    )
    .join('');
  return `<svg width="${(size * width) / 24}" height="${size}" viewBox="0 0 ${width} 24">${body}</svg>`;
}

const cell = (style: MascotStyle, mood: MascotMood, pose: MascotPose, p: Record<MascotPaint, string>, width = mascotWidth(pose)) => {
  const shapes = mascotShapes(style, mood, pose, width);
  return `<td>${svg(shapes, p, 48, width)}<br>${svg(shapes, p, 24, width)}</td>`;
};

function table(p: Record<MascotPaint | 'bg', string>, title: string, cols: string[], rows: string[]): string {
  const head = `<tr><td><b>${title}</b></td>${cols.map((c) => `<td>${c}</td>`).join('')}</tr>`;
  return `<table style="background:${p.bg};color:${p.ink};font:12px sans-serif;border-spacing:10px">${head}${rows.join('')}</table>`;
}

function sections(theme: 'light' | 'dark'): string {
  const p = THEMES[theme];
  const moods = table(p, 'moods', [...MASCOT_MOODS], MASCOT_STYLES.map((st) => `<tr><td>${st}</td>${MASCOT_MOODS.map((m) => cell(st, m, {}, p)).join('')}</tr>`));
  const gazes = table(
    p,
    'gaze',
    [...MASCOT_GAZES],
    MASCOT_STYLES.flatMap((st) => (['idle', 'happy'] as const).map((m) => `<tr><td>${st} ${m}</td>${MASCOT_GAZES.map((g) => cell(st, m, { gaze: g }, p)).join('')}</tr>`)),
  );
  const handCols = [...MASCOT_PROPS.flatMap((pr) => [pr, `${pr} ·1`]), 'point →', 'point ↗', 'point ↘', '← left'];
  const hands = table(
    p,
    'hands',
    handCols,
    MASCOT_STYLES.map(
      (st) =>
        `<tr><td>${st}</td>${MASCOT_PROPS.flatMap((pr) => [cell(st, 'idle', { prop: pr }, p), cell(st, 'idle', { prop: pr, beat: 1 }, p)]).join('')}${cell(st, 'idle', { point: true, gaze: 'right' }, p)}${cell(st, 'idle', { point: true, gaze: 'up-right' }, p)}${cell(st, 'idle', { point: true, gaze: 'down-right' }, p)}${cell(st, 'happy', { prop: 'magnifier', gaze: 'left' }, p)}</td></tr>`,
    ),
  );
  const acts = MASCOT_ACT_NAMES.map((name) => {
    const act = MASCOT_ACTS[name];
    const steps = act.frames.length;
    const row = (st: MascotStyle) => {
      const cells = [];
      for (let s = 0; s <= steps; s++) {
        const pic = mascotPicture({ mood: name === 'idea' || name === 'cheer' ? 'happy' : 'idle', act: name, step: s === steps ? Infinity : s, pose: name === 'point' ? { gaze: 'down-right' } : null });
        cells.push(cell(st, pic.mood, pic.pose, p, pic.width));
      }
      return `<tr><td>${name} · ${st}</td>${cells.join('')}</tr>`;
    };
    return MASCOT_STYLES.map(row).join('');
  });
  const actTable = table(p, 'acts', ['frame 1', 'frame 2', 'frame 3 / rest'], acts);
  return moods + gazes + hands + actTable;
}

const out = resolve(process.argv[2] ?? 'mascot-preview.html');
writeFileSync(out, `<!doctype html><meta charset="utf-8"><title>Mascot preview</title><body style="margin:0">${sections('light')}${sections('dark')}</body>`);
console.log(`wrote ${out}`);
