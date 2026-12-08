/**
 * @handle rules (docs/decisions/PROFILE.md §2). Every surface validates here
 * first; the `claim_handle` RPC (supabase/sync-schema.sql) checks the same
 * rules again and is the only writer, because uniqueness can't be kept
 * offline. Keep HANDLE_RE / RESERVED_HANDLES in step with that function.
 */

export const HANDLE_MIN = 3;
export const HANDLE_MAX = 20;
/** Changes allowed per window; the old handle is held for the same window. */
export const HANDLE_CHANGES_PER_WINDOW = 2;
export const HANDLE_WINDOW_DAYS = 14;

/** Lowercase letter first, then letters, digits, `_` or `.`; no `..`, no trailing `.`. */
export const HANDLE_RE = /^[a-z][a-z0-9_.]{2,19}$/;

/** Route and system words, plus anything that reads as staff. `incline*` is blocked separately. */
export const RESERVED_HANDLES: readonly string[] = [
  'about', 'account', 'admin', 'administrator', 'ai', 'api', 'app', 'ask', 'auth', 'billing',
  'blog', 'changelog', 'coach', 'connected', 'contact', 'dashboard', 'edit', 'everyone',
  'explore', 'export', 'feed', 'followers', 'following', 'help', 'home', 'import', 'inbox',
  'legal', 'login', 'logout', 'me', 'mcp', 'measurements', 'mod', 'moderator', 'new',
  'null', 'official', 'owner', 'privacy', 'profile', 'progress', 'reports', 'root',
  'routines', 'programs', 'search', 'security', 'settings', 'signin', 'signup', 'staff',
  'status', 'support', 'system', 'team', 'terms', 'tilt', 'u', 'undefined', 'user',
  'users', 'workouts', 'www', 'exercises',
];

export type HandleProblem = 'empty' | 'too_short' | 'too_long' | 'start' | 'chars' | 'dots' | 'reserved';

export const HANDLE_PROBLEM_COPY: Readonly<Record<HandleProblem, string>> = {
  empty: 'Pick a username',
  too_short: `At least ${HANDLE_MIN} characters`,
  too_long: `At most ${HANDLE_MAX} characters`,
  start: 'Start with a letter',
  chars: 'Letters, numbers, _ and . only',
  dots: 'No double dots or a dot at the end',
  reserved: 'That one is reserved',
};

/** What the person typed → the stored form: trimmed, no leading @, lowercase. */
export function normalizeHandle(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

export function validateHandle(raw: string): { ok: true; handle: string } | { ok: false; problem: HandleProblem; message: string } {
  const h = normalizeHandle(raw);
  const fail = (problem: HandleProblem) => ({ ok: false as const, problem, message: HANDLE_PROBLEM_COPY[problem] });
  if (!h) return fail('empty');
  if (h.length < HANDLE_MIN) return fail('too_short');
  if (h.length > HANDLE_MAX) return fail('too_long');
  if (!/^[a-z]/.test(h)) return fail('start');
  if (!/^[a-z0-9_.]+$/.test(h)) return fail('chars');
  if (h.includes('..') || h.endsWith('.')) return fail('dots');
  if (RESERVED_HANDLES.includes(h) || h.startsWith('incline')) return fail('reserved');
  return { ok: true, handle: h };
}

/** A starting suggestion from a display name ("Chris D'Costa" → "chris_d_costa"); may still be taken. */
export function suggestHandle(name: string): string {
  let base = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^[^a-z]+/, '')
    .slice(0, HANDLE_MAX)
    .replace(/[_.]+$/, '');
  if (base.length < HANDLE_MIN) base = `${base}lifts`;
  if (validateHandle(base).ok) return base;
  const alt = `${base.slice(0, HANDLE_MAX - 2)}_1`;
  return validateHandle(alt).ok ? alt : 'lifter_1';
}

/** Server refusals from `claim_handle`, mapped to copy. */
export type ClaimRefusal = 'invalid' | 'taken' | 'limit' | 'signed_out';
export const CLAIM_REFUSAL_COPY: Readonly<Record<ClaimRefusal, string>> = {
  invalid: 'That username isn’t allowed',
  taken: 'Taken. Try another',
  limit: `You can change it ${HANDLE_CHANGES_PER_WINDOW} times every ${HANDLE_WINDOW_DAYS} days`,
  signed_out: 'Sign in to claim a username',
};
