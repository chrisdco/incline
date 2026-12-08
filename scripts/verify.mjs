#!/usr/bin/env node
/**
 * Runs CI's quality job locally, same steps, same order (.github/workflows/ci.yml),
 * stopping at the first failure. Run before every push: `node scripts/verify.mjs`
 * (or `pnpm verify`). `--fast` skips the integration tests. `--hook` runs only
 * the few-second checks (typecheck, oxlint, contracts): the git pre-push hook
 * in .githooks/ uses it (`pnpm hooks:install` once per clone).
 *
 * Calls each tool's node entry directly instead of `pnpm exec`, so it also works
 * in worktrees whose node_modules is a junction (pnpm refuses those).
 *
 * Keep in sync with ci.yml when a step is added there.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const hook = process.argv.includes('--hook');
const fast = hook || process.argv.includes('--fast');
const tsc = existsSync('node_modules/typescript-7/bin/tsc') ? 'node_modules/typescript-7/bin/tsc' : 'node_modules/typescript/bin/tsc';

const all = [
  ['typecheck', [tsc, '--noEmit']],
  ['oxlint', ['node_modules/oxlint/bin/oxlint', '--quiet']],
  // expo lint's scope: /src, /app, /components (only src exists here).
  ['eslint', ['node_modules/eslint/bin/eslint.js', 'src', '--cache', '--cache-location', 'node_modules/.cache/verify/eslint/']],
  ['contracts in sync', ['scripts/sync-contracts.mjs', '--check']],
  ['React Compiler', ['scripts/compiler-check.mjs']],
  ['tests', ['node_modules/vitest/vitest.mjs', 'run', '--config', 'vitest.config.mts', '--exclude', '**/*.integration.test.ts']],
  ...(fast ? [] : [['integration tests', ['node_modules/vitest/vitest.mjs', 'run', '--config', 'vitest.config.mts', 'integration']]]),
];
const steps = hook ? all.filter(([name]) => ['typecheck', 'oxlint', 'contracts in sync'].includes(name)) : all;

/**
 * Windows Smart App Control / WDAC can refuse oxlint's unsigned native
 * binding ("Cannot find native binding" ... "Application Control policy").
 * Then run the same oxlint version as a Linux binary inside WSL, which the
 * policy doesn't cover. Needs WSL with nvm Node; installs oxlint once into
 * ~/.cache/oxlint-<version> there. Slower (Windows files over 9P), same rules.
 */
function oxlintViaWsl() {
  if (process.platform !== 'win32') return null;
  const probe = spawnSync(process.execPath, ['node_modules/oxlint/bin/oxlint', '--version'], { encoding: 'utf8' });
  if (probe.status === 0 || !/native binding/i.test(`${probe.stdout}${probe.stderr}`)) return null;
  const version = JSON.parse(readFileSync('node_modules/oxlint/package.json', 'utf8')).version;
  const cwd = process.cwd().replace(/\\/g, '/').replace(/^([A-Za-z]):/, (_, d) => `/mnt/${d.toLowerCase()}`);
  const script = [
    'export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh" >/dev/null 2>&1',
    `dir="$HOME/.cache/oxlint-${version}"`,
    `[ -x "$dir/node_modules/.bin/oxlint" ] || { mkdir -p "$dir" && npm i --prefix "$dir" --silent --no-save oxlint@${version}; }`,
    `cd '${cwd}' && "$dir/node_modules/.bin/oxlint" --quiet`,
  ].join('; ');
  console.log('  native oxlint is blocked on this PC (Application Control); running it in WSL');
  return () => spawnSync('wsl', ['-e', 'bash', '-c', script], { stdio: 'inherit' });
}

for (const [name, args] of steps) {
  const started = Date.now();
  process.stdout.write(`▸ ${name}\n`);
  const viaWsl = name === 'oxlint' ? oxlintViaWsl() : null;
  // The WSL fallback takes ~40 s; too slow for a push hook. CI runs oxlint anyway.
  if (viaWsl && hook) {
    process.stdout.write('  skipped in the hook (native oxlint blocked here; CI runs it)\n');
    continue;
  }
  const r = viaWsl ? viaWsl() : spawnSync(process.execPath, args, { stdio: 'inherit' });
  if (r.status !== 0) {
    console.error(`\n✗ ${name} failed: CI would fail the same way.`);
    process.exit(r.status ?? 1);
  }
  process.stdout.write(`  ok (${((Date.now() - started) / 1000).toFixed(1)}s)\n`);
}
console.log(hook ? '\n✓ Pre-push checks pass (the full suite runs in CI).' : '\n✓ All CI quality steps pass.');
