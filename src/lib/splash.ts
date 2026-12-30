import * as SplashScreen from 'expo-splash-screen';

/**
 * One hand-off from the native splash to the first real screen (WORK-QUEUE
 * Build 3, "JS loading hand-off"). The root layout keeps the splash up past
 * DB open; whoever shows the first meaningful screen releases it: Home once
 * its first queries settle, the boot gate when it routes to sign-in,
 * onboarding or a blocking screen. A safety timer means a missed release
 * can only cost a short wait, never a frozen splash.
 */
let released = false;
let safety: ReturnType<typeof setTimeout> | null = null;

const listeners = new Set<() => void>();

export function releaseSplash(): void {
  if (released) return;
  released = true;
  if (safety) clearTimeout(safety);
  void SplashScreen.hideAsync().catch(() => {});
  for (const l of listeners) l();
  listeners.clear();
}

/** True once the native splash has been released. */
export function isSplashReleased(): boolean {
  return released;
}

/** Run `cb` when the native splash is released (the splash morph starts then). */
export function onSplashRelease(cb: () => void): () => void {
  if (released) {
    cb();
    return () => {};
  }
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Longest the splash may outlive DB open. */
export const SPLASH_SAFETY_MS = 2500;
/** Opened straight into another screen (widget, notification, link): only Home hands off by itself, so don't sit out the safety. */
export const SPLASH_DIRECT_MS = 300;

export function armSplashSafety(ms = SPLASH_SAFETY_MS): void {
  if (released || safety) return;
  safety = setTimeout(releaseSplash, ms);
}
