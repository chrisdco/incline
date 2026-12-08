import { APP_VERSION_HEADER } from '@/contracts/ai/usage';

/**
 * The app's version on managed-AI requests, so the usage dashboard can tell a
 * client bug (one version hammering) from genuine use. Version only: no device
 * id, nothing about the person (docs/decisions/AI-USAGE.md, Privacy).
 */
let version: string | null | undefined;

export function appVersionHeaders(): Record<string, string> {
  if (version === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy: native module, absent in tests
      version = (require('expo-application') as { nativeApplicationVersion: string | null }).nativeApplicationVersion ?? null;
    } catch {
      version = null;
    }
  }
  return version ? { [APP_VERSION_HEADER]: version } : {};
}
