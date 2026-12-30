/** What a password sign-in needs next. */
export type SignInStep = 'done' | 'email_code' | 'other';

export function signInStep(status: string | null, secondFactors: readonly { strategy: string }[] | null | undefined): SignInStep {
  if (status === 'complete') return 'done';
  const extraStep = status === 'needs_second_factor' || status === 'needs_client_trust';
  return extraStep && secondFactors?.some((f) => f.strategy === 'email_code') ? 'email_code' : 'other';
}

export const SIGN_IN_OTHER_COPY =
  'This sign-in needs one more step that the app can’t do. Continue with Google, or tap Forgot password to get a code by email.';
export const RESET_NEXT_COPY = 'One more step: sign in with your new password, or continue with Google.';
