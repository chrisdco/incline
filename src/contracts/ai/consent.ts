/**
 * Third-party AI consent version (App Store 5.1.2(i); FOUNDATION-REVIEW G1).
 * Bump when the processors or what we send changes: every device asks again.
 * The client sends it as `x-incline-ai-consent` so the edge can audit/enforce.
 */
// 2 (2026-12-02): Google Gemini replaced OpenRouter as the fallback processor.
// 3 (2026-12-11): Cloudflare Workers AI added as a third processor.
export const AI_CONSENT_VERSION = 3;
export const AI_CONSENT_HEADER = 'x-incline-ai-consent';
/**
 * The lowest version the edge accepts. Raise it to AI_CONSENT_VERSION only once
 * the app that asks for the new version is out (OTA), and before the new
 * processor gets traffic: Workers AI rows stay inert until its secrets are set.
 */
export const AI_CONSENT_ENFORCED = 2;

/** Consent version a slot's processor first appeared in (upstream.ts slot ids). */
export const SLOT_CONSENT: Readonly<Record<string, number>> = { workers: 3 };

/** Only the slots whose processor this consent version names. Unknown consent (tasks) = the oldest set. */
export function slotsForConsent<T extends { id: string }>(slots: readonly T[], consent: number | null): T[] {
  return slots.filter((s) => (consent ?? 0) >= (SLOT_CONSENT[s.id] ?? 0));
}

/** Who processes "Incline AI" requests, named on every consent screen (app, web). */
export const INCLINE_AI_PROCESSORS = ['Groq', 'Google Gemini', 'Cloudflare Workers AI'] as const;
/** "Groq, Google Gemini and Cloudflare Workers AI": the processors as one phrase. */
export const INCLINE_AI_PROCESSORS_TEXT = `${INCLINE_AI_PROCESSORS.slice(0, -1).join(', ')} and ${INCLINE_AI_PROCESSORS[INCLINE_AI_PROCESSORS.length - 1]}`;
export const INCLINE_AI_ROUTER = 'Cloudflare AI Gateway';
