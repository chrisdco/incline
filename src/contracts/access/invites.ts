/**
 * Invitations (docs/decisions/PEOPLE.md): sign-up is invite-only, and the
 * invitation carries the person's starting profile in Clerk's public
 * metadata, which only our server can write. Shared by the `people` function,
 * the web People page and the phone.
 */
import type { AccessProfile } from './features';

/** Clerk public metadata key holding an `access_profiles.id`. */
export const INVITE_PROFILE_KEY = 'incline_profile';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/;

export function isProfileId(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

/** The starting profile in a Clerk user's or invitation's public metadata. */
export function profileIdFrom(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== 'object') return null;
  const id = (metadata as Record<string, unknown>)[INVITE_PROFILE_KEY];
  return isProfileId(id) ? id : null;
}

export type NewInvite = { email: string; profileId: string };

export function parseNewInvite(body: unknown): NewInvite | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as { email?: unknown; profile_id?: unknown };
  const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
  if (email.length > 254 || !EMAIL_RE.test(email) || !isProfileId(b.profile_id)) return null;
  return { email, profileId: b.profile_id };
}

export const INVITE_STATUSES = ['pending', 'accepted', 'revoked', 'expired'] as const;
export type InviteStatus = (typeof INVITE_STATUSES)[number];

export type Invite = {
  id: string;
  email: string;
  status: InviteStatus;
  profileId: string | null;
  /** Epoch ms. */
  createdAt: number;
  /** The link to share by hand; only while pending, and only when Clerk returns it. */
  url: string | null;
};

/** One Clerk invitation, or null when it isn't one. */
export function inviteFromClerk(value: unknown): Invite | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (typeof v.id !== 'string' || typeof v.email_address !== 'string') return null;
  const status = (INVITE_STATUSES as readonly unknown[]).includes(v.status) ? (v.status as InviteStatus) : null;
  if (!status) return null;
  const url = status === 'pending' && typeof v.url === 'string' && v.url.startsWith('https://') ? v.url : null;
  return {
    id: v.id,
    email: v.email_address,
    status,
    profileId: profileIdFrom(v.public_metadata),
    createdAt: Number(v.created_at) || 0,
    url,
  };
}

export type InviteError = 'invalid' | 'already_member' | 'already_invited' | 'rate_limited' | 'unavailable';

/** Plain words for the person sending the invite. */
export const INVITE_ERROR_COPY: Record<InviteError, string> = {
  invalid: 'Check the email address and pick a profile.',
  already_member: 'That email already has an account.',
  already_invited: 'That email already has a pending invite. Cancel it first to send a new one.',
  rate_limited: 'Too many invites in the last hour. Try again later.',
  unavailable: "Couldn't send the invite. Try again.",
};

/** Clerk's refusal in our terms. */
export function inviteErrorFrom(status: number, body: unknown): InviteError {
  if (status === 429) return 'rate_limited';
  const errors = (body as { errors?: { code?: unknown }[] } | null)?.errors;
  const code = Array.isArray(errors) ? errors[0]?.code : null;
  if (code === 'form_identifier_exists') return 'already_member';
  if (code === 'duplicate_record') return 'already_invited';
  if (typeof code === 'string' && code.startsWith('form_param')) return 'invalid';
  return 'unavailable';
}

/**
 * A profile's `defaults`: where a new person's settings start. They fill in
 * onboarding and can be changed there or later; never re-applied.
 */
export type StartingDefaults = {
  unit?: 'metric' | 'imperial';
  experience?: 'beginner' | 'intermediate' | 'advanced';
  showRpe?: boolean;
  weeklyGoal?: number;
  restSeconds?: number;
};

function whole(value: unknown, min: number, max: number): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : undefined;
}

/** Keeps known, valid values and drops the rest, so a typo in a profile can't break a phone. */
export function parseStartingDefaults(value: unknown): StartingDefaults {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const v = value as Record<string, unknown>;
  const out: StartingDefaults = {};
  if (v.unit === 'metric' || v.unit === 'imperial') out.unit = v.unit;
  if (v.experience === 'beginner' || v.experience === 'intermediate' || v.experience === 'advanced') out.experience = v.experience;
  if (typeof v.showRpe === 'boolean') out.showRpe = v.showRpe;
  const goal = whole(v.weeklyGoal, 1, 7);
  if (goal !== undefined) out.weeklyGoal = goal;
  const rest = whole(v.restSeconds, 15, 600);
  if (rest !== undefined) out.restSeconds = rest;
  return out;
}

/** A profile as the People page lists it. */
export type ProfileOption = AccessProfile & { id: string; name: string; note: string | null };
