import { describe, expect, it } from 'vitest';

import { isNotInvited, NOT_INVITED_COPY, signInErrorText } from '@/auth/auth-error';

describe('signInErrorText', () => {
  it('explains invite-only sign-up, from Google or email', () => {
    expect(signInErrorText({ errors: [{ code: 'sign_up_mode_restricted', message: 'Sign ups are currently disabled.' }] }, 'x')).toBe(NOT_INVITED_COPY);
    expect(signInErrorText({ errors: [{ code: 'form_identifier_not_found', message: "Couldn't find your account." }] }, 'x')).toBe(NOT_INVITED_COPY);
  });
  it('keeps other messages', () => {
    expect(signInErrorText({ errors: [{ code: 'form_password_incorrect', message: 'Password is incorrect.' }] }, 'x')).toBe('Password is incorrect.');
    expect(signInErrorText(new Error('offline'), 'x')).toBe('offline');
    expect(signInErrorText(null, 'x')).toBe('x');
    expect(isNotInvited(new Error('offline'))).toBe(false);
  });
});
