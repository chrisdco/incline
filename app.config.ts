import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * app.json stays the static config; this file adds what depends on env.
 *
 * - Clerk's Google sign-in reads its client ID from `extra` (node_modules
 *   never get EXPO_PUBLIC_ inlining), so it is set here at build time instead
 *   of patched into Constants at runtime (#393).
 * - The value is identical in every EAS environment that sets it, so the
 *   fingerprint job and the build agree.
 *
 * Which CPU architectures an APK carries is NOT set here: it differs per build
 * profile, and anything in app config feeds the fingerprint, which the
 * deploy workflow computes without a profile. eas.json sets
 * ORG_GRADLE_PROJECT_reactNativeArchitectures per profile instead.
 *
 * - Android push (inbox pushes, docs/decisions/INBOX.md) needs Firebase's
 *   google-services.json. EAS builds get it from the `GOOGLE_SERVICES_JSON`
 *   file variable (set it in every environment, or the fingerprint differs);
 *   local builds set GOOGLE_SERVICES_JSON=./google-services.json. Without it the
 *   app still runs and the Notifications screen says this build can't get
 *   pushes.
 */
const googleServicesFile = process.env.GOOGLE_SERVICES_JSON || undefined;

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...(config as ExpoConfig),
  ...(googleServicesFile ? { android: { ...config.android, googleServicesFile } } : {}),
  // `pnpm walk` runs the real app in a browser: one page, nothing pre-rendered.
  ...(process.env.INCLINE_WALK === '1' ? { web: { ...config.web, output: 'single' as const } } : {}),
  extra: {
    ...config.extra,
    EXPO_PUBLIC_CLERK_GOOGLE_WEB_CLIENT_ID: process.env.EXPO_PUBLIC_CLERK_GOOGLE_WEB_CLIENT_ID,
  },
});
