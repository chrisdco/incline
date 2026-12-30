import { describe, expect, it } from 'vitest';

import { signInStep } from '@/auth/sign-in-step';

describe('signInStep', () => {
  it('asks for the emailed code when that is offered', () => {
    expect(signInStep('complete', null)).toBe('done');
    expect(signInStep('needs_client_trust', [{ strategy: 'email_code' }])).toBe('email_code');
    expect(signInStep('needs_second_factor', [{ strategy: 'totp' }, { strategy: 'email_code' }])).toBe('email_code');
  });
  it('has an answer for every other status', () => {
    expect(signInStep('needs_second_factor', [{ strategy: 'totp' }])).toBe('other');
    expect(signInStep('needs_new_password', [{ strategy: 'email_code' }])).toBe('other');
    expect(signInStep(null, null)).toBe('other');
  });
});
