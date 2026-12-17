/**
 * The owner's People page (docs/decisions/PEOPLE.md §5): what it lists, what
 * an edit may contain and who may make it. The `people` function enforces
 * `canEditPerson`; the web only hides what it would refuse.
 *
 * Access only, never training: seeing someone's workouts needs a coach link
 * they accepted, not an admin account.
 */
import { isFeatureKey, type AccessStatus, type FeatureKey, type Tier } from './features';
import type { CoachingOf } from '../people/coach';
import { isProfileId } from './invites';

/** Features with a switch. The rest of FEATURES has nothing behind it yet, or no check of its own. */
export const SWITCHABLE: readonly { key: FeatureKey; label: string; hint: string }[] = [
  { key: 'ai.ask', label: 'Ask', hint: 'Chat about their training' },
  { key: 'ai.narrate', label: 'Workout notes', hint: 'A short AI note after a workout' },
  { key: 'ai.plans', label: 'AI plans', hint: 'Build and edit plans and routines with AI' },
  { key: 'mcp', label: 'Connected AI', hint: 'Use Incline from Claude and other apps' },
];

export function isSwitchable(value: unknown): value is FeatureKey {
  return SWITCHABLE.some((s) => s.key === value);
}

export type Person = {
  id: string;
  email: string | null;
  name: string | null;
  /** Epoch ms. */
  joinedAt: number;
  lastActiveAt: number | null;
  /** With their profile applied. */
  tier: Tier;
  /** On their own row, before a profile. */
  ownTier: Tier;
  status: AccessStatus;
  profileId: string | null;
  /** This person's own switches, on top of their profile. */
  on: FeatureKey[];
  off: FeatureKey[];
  /** What they can use now, everything counted. */
  features: FeatureKey[];
  /** AI requests in the last 7 days. */
  aiWeek: number;
  /** Feedback not looked at yet. */
  waiting: number;
  /** The asking person's open coach link with them. */
  coaching: CoachingOf | null;
  /** Whether the person asking may change this one. */
  editable: boolean;
};

export type PersonEdit = { profileId: string | null; status: AccessStatus; on: FeatureKey[]; off: FeatureKey[] };

function switches(value: unknown): FeatureKey[] | null {
  if (!Array.isArray(value) || !value.every(isSwitchable)) return null;
  return [...new Set(value)].filter(isFeatureKey);
}

/** The whole edit or nothing: a half-understood change to someone's access is refused. */
export function parsePersonEdit(body: unknown): PersonEdit | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  const on = switches(b.on);
  const off = switches(b.off);
  if (!on || !off || on.some((k) => off.includes(k))) return null;
  if (b.status !== 'active' && b.status !== 'suspended') return null;
  if (b.profileId !== null && !isProfileId(b.profileId)) return null;
  return { profileId: b.profileId, status: b.status, on, off };
}

/** Switches this page doesn't show survive an edit made here. */
export function keepHiddenKeys(edited: readonly FeatureKey[], stored: readonly string[] | null): string[] {
  return [...edited, ...(stored ?? []).filter((k) => !isSwitchable(k))];
}

/**
 * Nobody edits themselves (a slip would lock them out) or an owner; staff
 * don't edit staff. Owner and staff are given in the database, not here.
 */
export function canEditPerson(actor: { id: string; tier: Tier }, target: { id: string; tier: Tier }): boolean {
  if (actor.id === target.id || target.tier === 'owner') return false;
  if (actor.tier === 'owner') return true;
  return actor.tier === 'staff' && target.tier !== 'staff';
}

/** A Clerk user's parts this page needs, or null when it isn't one. */
export function clerkPerson(value: unknown): Pick<Person, 'id' | 'email' | 'name' | 'joinedAt' | 'lastActiveAt'> | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (typeof v.id !== 'string') return null;
  const emails = Array.isArray(v.email_addresses) ? (v.email_addresses as { id?: unknown; email_address?: unknown }[]) : [];
  const primary = emails.find((e) => e.id === v.primary_email_address_id) ?? emails[0];
  const name = [v.first_name, v.last_name].filter((p) => typeof p === 'string' && p).join(' ');
  return {
    id: v.id,
    email: typeof primary?.email_address === 'string' ? primary.email_address : null,
    name: name || null,
    joinedAt: Number(v.created_at) || 0,
    lastActiveAt: Number(v.last_active_at) || null,
  };
}
