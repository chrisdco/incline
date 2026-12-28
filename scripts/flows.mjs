#!/usr/bin/env node
/**
 * Keeps docs/flows honest: every test and walk it names exists, every screen
 * belongs to a flow, and the summary table is current.
 *
 *   pnpm flows           check, then list the gaps
 *   pnpm flows phone     what to try on a real phone
 *   pnpm flows --write   renew the table in docs/flows/README.md
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { WALKS } from './walk/walks.mjs';

const root = resolve(import.meta.dirname, '..');
const DIR = join(root, 'docs/flows');
const KINDS = ['test', 'walk', 'phone', 'gap'];

const filesIn = (dir, match) =>
  readdirSync(join(root, dir), { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && match.test(f.name))
    .map((f) => join(f.parentPath, f.name));

/** @returns {{ title: string, area: string, file: string, screens: string[], cases: { kind: string, text: string, tests: string[], walks: string[], last?: string, line: number }[] }[]} */
export function parseFlows(file, source) {
  const flows = [];
  const problems = [];
  const area = source.match(/^# (.+)$/m)?.[1] ?? file;
  source.split(/\r?\n/).forEach((line, i) => {
    if (line.startsWith('## ')) flows.push({ title: line.slice(3).trim(), area, file, screens: [], cases: [] });
    const flow = flows.at(-1);
    if (!flow) return;
    const screens = line.match(/Screens: (.+)$/)?.[1];
    if (screens) flow.screens.push(...screens.split(',').map((s) => s.trim()));
    if (!line.startsWith('- ')) return;
    const [, kind, rest] = line.match(/^- \[(\w+)\] (.+)$/) ?? [];
    const at = `${file}:${i + 1}`;
    if (!KINDS.includes(kind)) return void problems.push(`${at}: a case starts with [test], [walk], [phone] or [gap]`);
    const [text, ...refs] = rest.split(' · ');
    const pick = (name) => refs.filter((r) => r.startsWith(`${name}: `)).map((r) => r.slice(name.length + 2).trim());
    const one = { kind, text, tests: pick('test'), walks: pick('walk'), last: pick('last')[0], line: i + 1 };
    for (const r of refs) if (!/^(test|walk|last): ./.test(r)) problems.push(`${at}: "${r}" is not test:, walk: or last:`);
    if (kind === 'test' && one.tests.length === 0) problems.push(`${at}: names no test`);
    if (kind === 'walk' && one.walks.length === 0) problems.push(`${at}: names no walk`);
    if (kind === 'phone' && !/^(never|\d{4}-\d{2}-\d{2})$/.test(one.last ?? '')) problems.push(`${at}: needs "last: never" or "last: 2027-01-31"`);
    flow.cases.push(one);
  });
  return { flows, problems };
}

/** /(app)/program/[id].tsx → /program/[id]. The tabs and sign-up keep their group: their own route is just "/". */
export function routeOf(path) {
  const parts = path.replace(/\\/g, '/').replace(/\.tsx$/, '').split('/');
  const kept = parts.filter((p, i) => !/^\((app|auth)\)$/.test(p) && !(p === '(tabs)' && !parts.includes('(app)')));
  if (kept.at(-1) === 'index' && !kept.includes('(tabs)') && kept[0] !== 'messages') kept.pop();
  return `/${kept.join('/')}`;
}

export function summary(flows) {
  const count = (cases, kind) => cases.filter((c) => c.kind === kind).length || '';
  const rows = flows.map((f) => `| [${f.area}](${f.file}) | ${f.title} | ${KINDS.map((k) => count(f.cases, k)).join(' | ')} |`);
  const all = flows.flatMap((f) => f.cases);
  return [
    '| Part | Flow | Test | Walk | Phone | Gap |',
    '|---|---|---|---|---|---|',
    ...rows,
    `| | **Total: ${all.length} cases** | ${KINDS.map((k) => `**${all.filter((c) => c.kind === k).length}**`).join(' | ')} |`,
  ].join('\n');
}

const between = /(<!-- summary:start -->\n)[\s\S]*?(<!-- summary:end -->)/;

export function checkFlows({ write = false } = {}) {
  const problems = [];
  const flows = [];
  for (const file of readdirSync(DIR).filter((f) => /^\d.*\.md$/.test(f)).sort()) {
    const parsed = parseFlows(file, readFileSync(join(DIR, file), 'utf8'));
    flows.push(...parsed.flows);
    problems.push(...parsed.problems);
  }

  // Every quoted text on a line that starts a test: `it.each([...])('title'` has its title behind other quotes.
  const titles = filesIn('src', /\.test\.tsx?$/)
    .flatMap((f) => readFileSync(f, 'utf8').split(/\r?\n/))
    .filter((l) => /^\s*(it|test)\b/.test(l))
    .map((l) => l.replace(/\\(['"`])/g, '$1'));
  for (const f of flows) {
    for (const c of f.cases) {
      const at = `${f.file}:${c.line}`;
      for (const t of c.tests) if (!titles.some((x) => x.includes(t))) problems.push(`${at}: no test is called "${t}"`);
      for (const w of c.walks) if (!Object.hasOwn(WALKS, w)) problems.push(`${at}: no walk is called "${w}"`);
    }
  }

  const listed = new Set(flows.flatMap((f) => f.screens));
  const app = join(root, 'src/app');
  const routes = filesIn('src/app', /\.tsx$/)
    .map((f) => f.slice(app.length + 1))
    .filter((f) => !/(^|[\\/])(_layout|\+[\w-]+)\.tsx$/.test(f))
    .map(routeOf);
  for (const r of routes) if (!listed.has(r)) problems.push(`the screen ${r} is in no flow`);
  for (const s of listed) if (!routes.includes(s)) problems.push(`docs/flows lists ${s}, which is not a screen`);

  const readme = join(DIR, 'README.md');
  const now = readFileSync(readme, 'utf8').replace(/\r\n/g, '\n');
  const next = now.replace(between, `$1${summary(flows)}\n$2`);
  if (next !== now) {
    if (write) writeFileSync(readme, next);
    else problems.push('the table in docs/flows/README.md is old: pnpm flows --write');
  }
  return { flows, problems };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { flows, problems } = checkFlows({ write: process.argv.includes('--write') });
  const kind = process.argv.includes('phone') ? 'phone' : 'gap';
  console.log(kind === 'phone' ? 'To try on a real phone, longest ago first:' : 'Gaps:');
  const wanted = flows.flatMap((f) => f.cases.filter((c) => c.kind === kind).map((c) => ({ ...c, f })));
  if (kind === 'phone') wanted.sort((a, b) => (a.last === 'never' ? '' : a.last).localeCompare(b.last === 'never' ? '' : b.last));
  for (const c of wanted) console.log(`  ${c.f.title}: ${c.text}${c.last ? ` (last: ${c.last})` : ''}  docs/flows/${c.f.file}:${c.line}`);
  if (problems.length > 0) {
    console.error(`\n${problems.length} to fix:\n${problems.map((p) => `  ${p}`).join('\n')}`);
    process.exit(1);
  }
}
