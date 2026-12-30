import { isClerkAPIResponseError } from '@clerk/expo';

import { signInServerReachable } from '@/lib/connection';

/** Whether the sign-in server answers right now. */
export function accountReachable(getToken: Parameters<typeof signInServerReachable>[0]): Promise<boolean> {
  return signInServerReachable(getToken, isClerkAPIResponseError);
}

/**
 * Signing out has to reach the server: the sign-in SDK keeps the session on
 * the phone until the server ends it.
 */
export const SIGN_OUT_OFFLINE = { title: 'Connect to sign out', description: 'Signing out needs a connection. You’re still signed in.' } as const;
