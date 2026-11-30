#!/usr/bin/env node
/**
 * Local emulator APK: free, no EAS build quota. Same env as the `emulator`
 * profile in eas.json (x86_64 only, Sentry upload off), built on this PC.
 *
 *   pnpm build:emulator                 # prebuild + assembleRelease
 *   pnpm build:emulator -- --install    # then adb install -r on emulator-5580
 *   pnpm build:emulator -- --no-prebuild --install   # reuse android/ (JS-only change)
 *   pnpm build:emulator -- --serial emulator-5580
 *
 * Needs JDK 17, ANDROID_HOME and (Windows) SDK CMake >= 3.31. Public keys come from .env.local / .env in
 * this checkout, or the main checkout's when this is a worktree.
 *
 * Limits (why EAS builds remain for releases):
 * - Windows computes a different fingerprint than EAS (CRLF, pnpm store
 *   paths), so this APK never matches an OTA. Fine for testing a branch;
 *   never share it as an alpha.
 * - It is signed with the debug keystore. Installing over an EAS-signed app
 *   fails with INSTALL_FAILED_UPDATE_INCOMPATIBLE: uninstall first (wipes the
 *   app's data) only when that is acceptable for the test.
 * - The adb server is shared with other projects: one device via -s, and it
 *   is never restarted.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const args = process.argv.slice(2).filter((a) => a !== '--');
const flag = (name) => args.includes(`--${name}`);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const serial = opt('serial', 'emulator-5580');
const isWin = process.platform === 'win32';
const root = process.cwd();

function loadDotenv(file, env) {
  if (!existsSync(file)) return false;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m && env[m[1]] === undefined) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return true;
}

/** The main checkout, when this is a git worktree (where .env.local lives). */
function mainCheckout() {
  try {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8' }).trim();
    return dirname(resolve(common));
  } catch {
    return root;
  }
}

const env = { ...process.env };
// The emulator profile in eas.json, minus the bypass (release bundles ignore it).
const profile = JSON.parse(readFileSync(join(root, 'eas.json'), 'utf8')).build.emulator.env;
for (const [k, v] of Object.entries(profile)) env[k] ??= v;
env.SENTRY_DISABLE_AUTO_UPLOAD = 'true';
env.NODE_ENV = 'production';

const envDirs = [...new Set([root, mainCheckout()])];
const loaded = envDirs.flatMap((d) => ['.env.local', '.env'].map((f) => join(d, f)).filter((f) => loadDotenv(f, env)));
console.log(`[build-emulator] env files: ${loaded.length ? loaded.join(', ') : 'none'}`);

const missing = ['EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY', 'EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_ANON_KEY'].filter((k) => !env[k]);
if (missing.length) {
  console.error(`[build-emulator] missing ${missing.join(', ')} (add them to .env.local)`);
  process.exit(1);
}
if (!env.JAVA_HOME && spawnSync('java', ['-version']).status !== 0) {
  console.error('[build-emulator] JDK 17 not found (set JAVA_HOME)');
  process.exit(1);
}
const sdk = env.ANDROID_HOME ?? env.ANDROID_SDK_ROOT;
if (!sdk) {
  console.error('[build-emulator] ANDROID_HOME is not set');
  process.exit(1);
}

function run(cmd, cmdArgs, cwd = root) {
  console.log(`[build-emulator] ${cmd} ${cmdArgs.join(' ')}`);
  const r = spawnSync(cmd, cmdArgs, { cwd, env, stdio: 'inherit', shell: isWin });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

const started = Date.now();
if (!flag('no-prebuild') || !existsSync(join(root, 'android'))) {
  run('npx', ['expo', 'prebuild', '--platform', 'android', '--clean', '--no-install']);
}

// Windows: the SDK's default CMake 3.22 ships ninja 1.10, which rejects
// paths over 260 chars (pnpm's .pnpm/<pkg>_<hash> dirs + Sentry's .cxx tree
// reach ~280). ninja 1.12 (CMake >= 3.31) honours LongPathsEnabled.
// Install once: sdkmanager "cmake;3.31.6".
if (isWin) {
  const cmakeRoot = join(sdk, 'cmake');
  const newest = existsSync(cmakeRoot)
    ? readdirSync(cmakeRoot)
        .filter((v) => /^\d+\.\d+\.\d+$/.test(v))
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
        .at(-1)
    : undefined;
  const [major = 0, minor = 0] = (newest ?? '').split('.').map(Number);
  if (!newest || major * 100 + minor < 331) {
    console.error(`[build-emulator] needs CMake >= 3.31 for long paths. Run: sdkmanager "cmake;3.31.6"`);
    process.exit(1);
  }
  const props = join(root, 'android', 'local.properties');
  const prev = existsSync(props) ? readFileSync(props, 'utf8').replace(/^cmake\.dir=.*\r?\n?/m, '') : '';
  writeFileSync(props, `${prev}cmake.dir=${join(cmakeRoot, newest).replace(/\\/g, '/')}\n`);
  console.log(`[build-emulator] CMake ${newest}`);
}

run(join(root, 'android', isWin ? 'gradlew.bat' : 'gradlew'), ['assembleRelease', '-PreactNativeArchitectures=x86_64'], join(root, 'android'));

const apk = join(root, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
if (!existsSync(apk)) {
  console.error(`[build-emulator] no APK at ${apk}`);
  process.exit(1);
}
console.log(`[build-emulator] APK: ${apk} (${Math.round((Date.now() - started) / 60000)} min)`);

if (flag('install')) {
  const adb = join(sdk, 'platform-tools', isWin ? 'adb.exe' : 'adb');
  const r = spawnSync(adb, ['-s', serial, 'install', '-r', apk], { encoding: 'utf8' });
  process.stdout.write(r.stdout ?? '');
  process.stderr.write(r.stderr ?? '');
  if (/INSTALL_FAILED_UPDATE_INCOMPATIBLE/.test(`${r.stdout}${r.stderr}`)) {
    console.error(
      `[build-emulator] the installed app is signed differently (an EAS build). ` +
        `Uninstall it first (this wipes its data): adb -s ${serial} uninstall com.chrisdc777.incline`,
    );
  }
  process.exit(r.status ?? 1);
}
