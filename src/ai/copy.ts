import type { AiFailure } from './types';

/** Switched off for the account or everyone (ACCESS.md), not by the person: nothing in settings turns it on. */
export const AI_SWITCHED_OFF_COPY = { title: 'Not available right now', body: 'This part is switched off for your account. Everything else works as usual.' };

/**
 * User-facing AI copy in one place (AI-ARCHITECTURE "Consistency": one tone,
 * one set of failure messages). Friendly, short, no blame, always a way on.
 */
export const AI_FAILURE_COPY: Record<AiFailure, { title: string; body: string }> = {
  disabled: { title: 'AI is off', body: 'Turn it on to get coaching in plain words. You choose what it may use.' },
  consent: { title: 'Allow AI to use your data', body: 'Choose which AI provider may receive the training data an answer needs.' },
  offline: { title: "You're offline", body: 'Everything else still works. AI will be back when you reconnect.' },
  rate_limited: { title: 'AI is resting for now', body: "You may have used today's allowance, or the service is busy. See your limits, or add your own key." },
  timeout: { title: 'That took too long', body: 'The AI service is slow right now. Try again in a moment.' },
  invalid_output: { title: "Couldn't put that together", body: 'The reply did not pass our checks, so we kept the standard text.' },
  unavailable: { title: "Can't reach AI", body: "The provider didn't answer. Check the key, model or address, or switch provider." },
  cancelled: { title: 'Cancelled', body: '' },
  error: { title: 'Something went wrong', body: 'Try again in a moment.' },
};

export function aiFailureCopy(reason: AiFailure): { title: string; body: string } {
  return AI_FAILURE_COPY[reason] ?? AI_FAILURE_COPY.error;
}
