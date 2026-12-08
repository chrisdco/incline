/**
 * Renders every look × mood of the character (src/contracts/visual/mascot.ts)
 * in light and dark, at 48 px and real size (24 px), into one HTML page.
 * Run it after any change to the geometry and look at the 24 px row: that's
 * where weak moods show up (MASCOT.md → "Checking a change").
 *
 *   node --experimental-strip-types scripts/mascot-preview.mts [out.html]
 *
 * Open the file in a browser (or serve its folder for the Claude browser pane).
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { MASCOT_MOODS, MASCOT_STYLES, mascotShapes, type MascotPaint, type MascotShape } from '../src/contracts/visual/mascot.ts';

// Classic teal accent; NATIVE_NEUTRALS for ink/background (src/styles/tokens.ts).
const THEMES: Record<'light' | 'dark', Record<MascotPaint | 'bg', string>> = {
  light: { ink: '#09090b', body: '#0d9488', onBody: '#f5f5f7', spark: '#F59E0B', muted: '#65656f', bg: '#f5f5f7' },
  dark: { ink: '#fafafa', body: '#2dd4bf', onBody: '#111113', spark: '#FBBF24', muted: '#9e9ea8', bg: '#111113' },
};

function svg(shapes: MascotShape[], p: Record<MascotPaint, string>, size: number): string {
  const body = shapes
    .map((s) =>
      s.kind === 'rect'
        ? `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" rx="${s.rx}" fill="${p[s.fill]}"/>`
        : s.kind === 'circle'
          ? `<circle cx="${s.cx}" cy="${s.cy}" r="${s.r}" fill="${p[s.fill]}"/>`
          : `<path d="${s.d}" fill="${s.fill ? p[s.fill] : 'none'}" stroke="${s.stroke ? p[s.stroke] : 'none'}" stroke-width="${s.width ?? 0}" stroke-linecap="round" stroke-linejoin="round"/>`,
    )
    .join('');
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24">${body}</svg>`;
}

function grid(theme: 'light' | 'dark'): string {
  const p = THEMES[theme];
  const head = `<tr><td></td>${MASCOT_MOODS.map((m) => `<td>${m}</td>`).join('')}</tr>`;
  const rows = MASCOT_STYLES.map(
    (style) =>
      `<tr><td>${style}</td>${MASCOT_MOODS.map((m) => {
        const shapes = mascotShapes(style, m);
        return `<td>${svg(shapes, p, 48)}<br>${svg(shapes, p, 24)}</td>`;
      }).join('')}</tr>`,
  ).join('');
  return `<table style="background:${p.bg};color:${p.ink};font:12px sans-serif;border-spacing:10px">${head}${rows}</table>`;
}

const out = resolve(process.argv[2] ?? 'mascot-preview.html');
writeFileSync(out, `<!doctype html><meta charset="utf-8"><title>Mascot preview</title><body style="margin:0">${grid('light')}${grid('dark')}</body>`);
console.log(`wrote ${out}`);
