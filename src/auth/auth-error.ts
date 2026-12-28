/**
 * Clerk's refusal when an account doesn't exist and sign-up is invite-only
 * (docs/decisions/PEOPLE.md). Google creates accounts on first use, so it can
 * hit this from the sign-in screen too.
 */
const NOT_INVITED: ReadonlySet<unknown> = new Set(['sign_up_mode_restricted', 'sign_up_restricted_waitlist', 'not_allowed_access']);

export const NOT_INVITED_COPY =
  'There is no Incline account for this email yet. Open your invitation to create one, then sign in here.';

function firstError(error: unknown): { code?: unknown; message?: unknown } | null {
  const errors = (error as { errors?: unknown } | null)?.errors;
  return Array.isArray(errors) ? (errors[0] as { code?: unknown; message?: unknown }) : null;
}

export function isNotInvited(error: unknown): boolean {
  return NOT_INVITED.has(firstError(error)?.code);
}

/** What to show for a failed sign-in: no account reads the same for Google and email. */
export function signInErrorText(error: unknown, fallback: string): string {
  const first = firstError(error);
  if (isNotInvited(error) || first?.code === 'form_identifier_not_found') return NOT_INVITED_COPY;
  if (typeof first?.message === 'string' && first.message) return first.message;
  return error instanceof Error && error.message ? error.message : fallback;
}
