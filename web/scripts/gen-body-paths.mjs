#!/usr/bin/env node
/**
 * Generates web/src/lib/body-paths.generated.ts from the app's body figure
 * (react-native-body-highlighter, MIT, the male front/back set), so the web
 * heat map draws exactly the figure the app does. Paths are rounded to one
 * decimal; they ship as a cached static sprite (see the end of this file).
 *
 *   node web/scripts/gen-body-paths.mjs [path/to/react-native-body-highlighter]
 *
 * The package is an app dependency (root node_modules); pass its folder when
 * running from a worktree that only installed web.
 */
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..');
const pkgDir = process.argv[2] ? resolve(process.argv[2]) : dirname(createRequire(join(repo, 'package.json')).resolve('react-native-body-highlighter/package.json'));
const require = createRequire(join(pkgDir, 'package.json'));

/**
 * Rounds a path to 0.1 by tokenizing it, not by regex on the text: SVG lets
 * numbers run together (".4.4", "1-2") and packs arc flags ("0 01"), so the
 * output is re-joined with explicit separators and flags stay single digits.
 */
const ARGS = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };
function round(d) {
  const out = [];
  let i = 0;
  let cmd = '';
  let argIndex = 0;
  const num = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i;
  while (i < d.length) {
    const ch = d[i];
    if (/[\s,]/.test(ch)) {
      i++;
      continue;
    }
    if (/[a-z]/i.test(ch)) {
      cmd = ch;
      argIndex = 0;
      out.push(ch);
      i++;
      continue;
    }
    const n = ARGS[cmd.toLowerCase()] ?? 0;
    const pos = n ? argIndex % n : 0;
    if (cmd.toLowerCase() === 'a' && (pos === 3 || pos === 4)) {
      out.push(d[i]); // arc flag: exactly one digit
      i++;
    } else {
      const m = num.exec(d.slice(i));
      if (!m) throw new Error(`bad path near "${d.slice(i, i + 20)}"`);
      out.push(String(Math.round(Number(m[0]) * 10) / 10));
      i += m[0].length;
    }
    argIndex++;
  }
  // Separator only between two values, and none before a minus sign.
  let res = '';
  for (let k = 0; k < out.length; k++) {
    const t = out[k];
    const prev = out[k - 1];
    if (k > 0 && !/^[a-z]$/i.test(t) && !/^[a-z]$/i.test(prev) && !t.startsWith('-')) res += ' ';
    res += t;
  }
  return res;
}

function side(parts) {
  const out = {};
  for (const p of parts) {
    const paths = [...(p.path?.common ?? []), ...(p.path?.left ?? []), ...(p.path?.right ?? [])].map(round);
    if (paths.length) out[p.slug] = (out[p.slug] ?? []).concat(paths);
  }
  return out;
}

// Outlines live in the wrapper component as the first Path's d attribute per side.
const wrapper = readFileSync(join(pkgDir, 'dist', 'components', 'SvgMaleWrapper.js'), 'utf8');
const outline = (s) => {
  const at = wrapper.indexOf(`side === "${s}" && (`);
  const start = at < 0 ? -1 : wrapper.indexOf(' d="', at);
  if (start < 0) throw new Error(`no ${s} outline in SvgMaleWrapper.js`);
  return round(wrapper.slice(start + 4, wrapper.indexOf('"', start + 4)));
};

const { bodyFront } = require('./dist/assets/bodyFront.js');
const { bodyBack } = require('./dist/assets/bodyBack.js');
const version = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8')).version;

const data = {
  front: { viewBox: '0 0 724 1448', outline: outline('front'), parts: side(bodyFront) },
  back: { viewBox: '724 0 724 1448', outline: outline('back'), parts: side(bodyBack) },
};

// The paths go into one static, content-hashed SVG (public/sprites/), and
// pages draw it with <use href>: the ~60 KB figure is fetched once and cached
// for good, instead of being inlined in every page's HTML and again in its
// React payload. The TS module only carries the URL and the part names.
const g = (id, paths, extra = '') => `<g id="${id}">${paths.map((d) => `<path d="${d}"${extra}/>`).join('')}</g>`;
const sideSvg = (name, s) =>
  Object.entries(s.parts).map(([slug, paths]) => g(`${name}-${slug}`, paths)).join('') +
  g(`${name}-outline`, [s.outline], ' fill="none" stroke-width="2" vector-effect="non-scaling-stroke"');
const svg = `<svg xmlns="http://www.w3.org/2000/svg"><!-- react-native-body-highlighter@${version} (MIT) -->${sideSvg('front', data.front)}${sideSvg('back', data.back)}</svg>\n`;
const hash = createHash('sha256').update(svg).digest('hex').slice(0, 10);
const spritesDir = join(here, '..', 'public', 'sprites');
mkdirSync(spritesDir, { recursive: true });
for (const old of readdirSync(spritesDir)) if (old.startsWith('body-')) rmSync(join(spritesDir, old));
writeFileSync(join(spritesDir, `body-${hash}.svg`), svg);

const sides = Object.fromEntries(Object.entries(data).map(([k, s]) => [k, { viewBox: s.viewBox, parts: Object.keys(s.parts) }]));
const file = `// GENERATED by web/scripts/gen-body-paths.mjs from react-native-body-highlighter@${version} (MIT). Do not edit.
export type BodySide = { viewBox: string; parts: string[] };
/** Static sprite with a <g id="{side}-{part}"> per muscle and "{side}-outline"; cached immutably (next.config headers). */
export const BODY_SPRITE = "/sprites/body-${hash}.svg";
export const BODY_SIDES: { front: BodySide; back: BodySide } = ${JSON.stringify(sides)};
`;
writeFileSync(join(here, '..', 'src', 'lib', 'body-paths.generated.ts'), file);
console.log(`wrote body-paths.generated.ts and sprites/body-${hash}.svg (${(svg.length / 1024).toFixed(1)} KB)`);
