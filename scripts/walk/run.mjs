#!/usr/bin/env node
/**
 * Walks the real app's screens the way a person would, in a browser.
 *
 *   pnpm walk                      every walk
 *   pnpm walk first-workout pounds only these
 *   pnpm walk --keep               leave the app running for the next run
 *
 * Each walk in walks.mjs starts as someone who just installed the app: empty
 * storage, no account, sync off (the dev sign-in bypass). Pictures land in
 * $WALK_OUT or the system temp folder, with a stop.png where a walk failed.
 *
 * What this cannot show: native sheets, haptics, notifications, the tab bar's
 * real look, and buttons that lose their background in a browser. Those need a
 * phone (docs/flows marks them).
 */
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { Person } from './person.mjs';
import { WALKS } from './walks.mjs';

const root = resolve(import.meta.dirname, '../..');
const args = process.argv.slice(2);
const keep = args.includes('--keep');
const names = args.filter((a) => !a.startsWith('--'));
const unknown = names.filter((n) => !WALKS[n]);
if (unknown.length > 0) {
  console.error(`No walk called ${unknown.join(', ')}. There are: ${Object.keys(WALKS).join(', ')}`);
  process.exit(2);
}
const chosen = names.length > 0 ? names : Object.keys(WALKS);
const out = process.env.WALK_OUT ?? join(tmpdir(), 'incline-walk');
const METRO = 8099;
const FRONT = 8098;
const AT_ONCE = 3;
/** Watching every file (`--keep`) is slow to start on Windows. */
const START_SECONDS = 240;

/** Playwright lives in web/ (its e2e tests); a global install works too. */
function chromium() {
  for (const from of [join(root, 'package.json'), join(root, 'web/package.json'), import.meta.url]) {
    for (const name of ['@playwright/test', 'playwright']) {
      try {
        return createRequire(from)(name).chromium;
      } catch {
        // Try the next place.
      }
    }
  }
  console.error('Playwright is missing. Run: pnpm --dir web install && pnpm --dir web exec playwright install chromium');
  process.exit(2);
}

const answers = async (port) => {
  try {
    return (await fetch(`http://127.0.0.1:${port}/`)).ok;
  } catch {
    return false;
  }
};

/** SQLite in a browser needs these two headers, which Metro does not send. */
const front = http.createServer((req, res) => {
  const up = http.request({ host: '127.0.0.1', port: METRO, path: req.url, method: req.method, headers: { ...req.headers, host: `127.0.0.1:${METRO}` } }, (r) => {
    res.writeHead(r.statusCode, { ...r.headers, 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'credentialless', 'cross-origin-resource-policy': 'cross-origin' });
    r.pipe(res);
  });
  up.on('error', () => res.destroy());
  req.pipe(up);
});

let metro = null;
const stop = (code) => {
  if (metro && !keep) {
    try {
      process.kill(-metro.pid);
    } catch {
      metro.kill();
    }
  }
  process.exit(code);
};
process.on('SIGINT', () => stop(130));

if (await answers(METRO)) {
  console.log(`Using the app server already on ${METRO}. If it was not started with --keep, it may still hold older code.`);
} else {
  const env = { ...process.env, INCLINE_WALK: '1', EXPO_PUBLIC_DEV_BYPASS_AUTH: '1', EXPO_PUBLIC_SAMPLE_HISTORY: '0', EXPO_NO_TELEMETRY: '1' };
  // CI switches off file watching. One run does not need it, and on Windows it
  // took minutes to start and dropped taps. `--keep` does: it would test old code.
  if (keep) delete env.CI;
  else env.CI = '1';
  metro = spawn(process.execPath, ['node_modules/expo/bin/cli', 'start', '--web', '--port', String(METRO), '--offline'], { cwd: root, env, stdio: 'ignore', detached: process.platform !== 'win32' });
  metro.unref();
  for (let i = 0; i < START_SECONDS && !(await answers(METRO)); i++) await new Promise((r) => setTimeout(r, 1000));
}
if (!(await answers(METRO))) {
  console.error(`The app server did not answer within ${START_SECONDS} seconds.`);
  stop(1);
}
const html = await (await fetch(`http://127.0.0.1:${METRO}/`)).text();
const bundle = html.match(/src="([^"]*\.bundle[^"]*)"/)?.[1]?.replaceAll('&amp;', '&');
const built = bundle ? await fetch(`http://127.0.0.1:${METRO}${bundle}`) : null;
await built?.text();
if (!built?.ok) {
  console.error('The app did not build for the browser. See: npx expo start --web');
  stop(1);
}
await new Promise((r) => front.listen(FRONT, '127.0.0.1', r));

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const browser = await chromium().launch();
const failed = [];
const queue = [...chosen];

async function walkNext() {
  for (let name = queue.shift(); name; name = queue.shift()) {
    const started = Date.now();
    const context = await browser.newContext({ viewport: { width: 412, height: 880 } });
    // No screen to keep awake here; refusing would put an error panel over the app.
    await context.addInitScript(() => Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => ({ release: async () => {}, addEventListener() {} }) } }));
    // Leo's photo and banner are drawn here; Mia's never loads, so her initials have to show.
    await context.addInitScript(() => {
      const svg = (w, h, inner) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${inner}</svg>`)}`;
      globalThis.walkPhoto = (id) =>
        id.endsWith('1') ? svg(100, 100, '<rect width="100" height="100" fill="#c9b79c"/><circle cx="50" cy="40" r="18" fill="#5b4636"/><ellipse cx="50" cy="95" rx="34" ry="32" fill="#2f4858"/>')
        : id.endsWith('2') ? svg(300, 100, '<rect width="300" height="100" fill="#33658a"/><path d="M0 100 80 30l60 50 60-60 100 80z" fill="#1f3f57"/>')
        : 'http://127.0.0.1:1/never.jpg';
    });
    const person = new Person(await context.newPage(), `http://127.0.0.1:${FRONT}`, join(out, name));
    try {
      await WALKS[name](person);
      const crashes = person.crashes();
      if (crashes.length > 0) throw new Error(`the app threw: ${crashes[0]}`);
      console.log(`✓ ${name} (${Math.round((Date.now() - started) / 1000)}s)`);
    } catch (e) {
      failed.push(name);
      await person.shot('stop').catch(() => {});
      console.log(`✗ ${name}: ${String(e.message).split('\n')[0]}\n    on screen: ${(await person.text().catch(() => '')).slice(-400)}`);
    }
    await context.close();
  }
}
await Promise.all(Array.from({ length: AT_ONCE }, walkNext));
await browser.close();
console.log(`\n${chosen.length - failed.length} of ${chosen.length} walks passed. Pictures: ${out}`);
stop(failed.length > 0 ? 1 : 0);
