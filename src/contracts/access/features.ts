/**
 * Who can use what (docs/decisions/ACCESS.md). One binary for everyone; the
 * server reads `account_access` and decides per account. Edge functions
 * enforce with `resolveAccess`; the app only hides what is off.
 *
 * Every new AI, social or experimental feature gets a key here in the same
 * PR, with each tier's default.
 */

export const TIERS = ['owner', 'staff', 'tester', 'friend', 'free', 'pro'] as const;
export type Tier = (typeof TIERS)[number];

export const FEATURES = [
  'ai.ask', // Ask chat (ai-chat)
  'ai.narrate', // workout narrations (ai-task `narrate`)
  'ai.plans', // routine and plan building / editing (ai-task template_edit, plan_*)
  'ai.memory', // Ask remembering facts across chats
  'mcp', // Claude and other MCP clients (incline-mcp)
  'social.feed', // others' workouts in Recent workouts
  'social.follow', // follow and follow requests
  'share.copy', // copy someone's shared workout
  'coach.others', // coach people who accept it; being coached needs no switch
] as const;
export type FeatureKey = (typeof FEATURES)[number];

export type AccessStatus = 'active' | 'suspended';

const ALL: readonly FeatureKey[] = FEATURES;
/** The feed, copying and coaching others are the owner's until walked with two accounts (NEXT-FEATURES.md); then add them here. */
const SOCIAL: readonly FeatureKey[] = ['social.follow'];

/** Everything that sends training to an AI. */
export const AI_FEATURES: readonly FeatureKey[] = ['ai.ask', 'ai.narrate', 'ai.plans', 'ai.memory', 'mcp'];

/**
 * Defaults per tier (ACCESS.md table). Tune here; overrides live per account.
 * AI is the owner's alone until sharing it is decided (owner, 2026-12-30);
 * one person can still be given a part of it on the People page.
 */
export const TIER_DEFAULTS: Record<Tier, { features: readonly FeatureKey[]; aiMultiplier: number }> = {
  // Sized for a handful of people on free model pools (AI-USAGE.md); an account's own ai_multiplier overrides.
  owner: { features: ALL, aiMultiplier: 4 },
  staff: { features: SOCIAL, aiMultiplier: 2 },
  tester: { features: SOCIAL, aiMultiplier: 1 },
  friend: { features: SOCIAL, aiMultiplier: 1 },
  free: { features: SOCIAL, aiMultiplier: 0.5 },
  pro: { features: SOCIAL, aiMultiplier: 3 },
};

/** An account with no row: invited accounts get a row; anyone else is free. */
export const DEFAULT_TIER: Tier = 'free';

/** `ai_flags` key that switches a feature off for everyone. */
export function featureFlag(key: FeatureKey): string {
  return `feature:${key}`;
}

export function isTier(value: unknown): value is Tier {
  return typeof value === 'string' && (TIERS as readonly string[]).includes(value);
}

export function isFeatureKey(value: unknown): value is FeatureKey {
  return typeof value === 'string' && (FEATURES as readonly string[]).includes(value);
}

function flagged(disabled: readonly string[], key: string): boolean {
  return disabled.some((d) => d === key || (d.endsWith('*') && key.startsWith(d.slice(0, -1))));
}

/** Tier defaults, plus `on`, minus `off`, minus global `feature:*` switches. Unknown keys are ignored. */
export function effectiveFeatures(
  tier: Tier,
  on: readonly string[] = [],
  off: readonly string[] = [],
  disabledFlags: readonly string[] = [],
): FeatureKey[] {
  const set = new Set<FeatureKey>(TIER_DEFAULTS[tier].features);
  for (const k of on) if (isFeatureKey(k)) set.add(k);
  for (const k of off) if (isFeatureKey(k)) set.delete(k);
  return FEATURES.filter((k) => set.has(k) && !flagged(disabledFlags, featureFlag(k)));
}

/** A shared preset (`access_profiles`, PEOPLE.md §1). Never owner or staff. */
export type AccessProfile = {
  tier: string | null;
  features_on: string[] | null;
  features_off: string[] | null;
};

/** A row of `account_access` as read by the service role (null: no row). */
export type AccessRow = {
  tier: string | null;
  status: string | null;
  features_on: string[] | null;
  features_off: string[] | null;
  ai_multiplier: number | null;
  /** Temporary boost (docs/decisions/AI-USAGE.md): counts only while `ai_boost_until` is in the future. */
  ai_boost_multiplier?: number | null;
  ai_boost_until?: string | null;
  profile?: AccessProfile | null;
};

export type Access = {
  tier: Tier;
  status: AccessStatus;
  /** Empty when suspended. */
  features: FeatureKey[];
  /** Multiplies AI daily quotas; 0 when suspended. Includes an active boost. */
  aiMultiplier: number;
  /** When an active boost ends (ISO), or null when no boost raises the multiplier. */
  boostUntil: string | null;
  /** The multiplier without any boost: what a permanent grant builds on. */
  baseMultiplier: number;
};

/** The tier or custom multiplier, then raised (never lowered) by a boost that has not ended. */
function multiplierOf(tier: Tier, row: AccessRow | null, now: number): Pick<Access, 'aiMultiplier' | 'boostUntil' | 'baseMultiplier'> {
  const custom = Number(row?.ai_multiplier);
  const base = Number.isFinite(custom) && custom > 0 ? Math.min(custom, 100) : TIER_DEFAULTS[tier].aiMultiplier;
  const boost = Number(row?.ai_boost_multiplier);
  const until = row?.ai_boost_until ? Date.parse(row.ai_boost_until) : NaN;
  if (Number.isFinite(boost) && boost > base && Number.isFinite(until) && until > now) {
    return { aiMultiplier: Math.min(boost, 100), boostUntil: new Date(until).toISOString(), baseMultiplier: base };
  }
  return { aiMultiplier: base, boostUntil: null, baseMultiplier: base };
}

/**
 * Profile first, then the account's own overrides. Owner and staff come only
 * from the account's row: they ignore a profile's tier, and a profile naming
 * one of them is ignored, so a preset can't grant or remove admin rights.
 */
function withProfile(row: AccessRow | null): { tier: Tier; on: string[]; off: string[] } {
  const own = isTier(row?.tier) ? row.tier : DEFAULT_TIER;
  const on = row?.features_on ?? [];
  const off = row?.features_off ?? [];
  const p = row?.profile;
  if (!p || own === 'owner' || own === 'staff') return { tier: own, on, off };
  const tier = isTier(p.tier) && p.tier !== 'owner' && p.tier !== 'staff' ? p.tier : own;
  return {
    tier,
    on: [...(p.features_on ?? []), ...on],
    // The account's own "on" wins over the profile's "off"; its own "off" wins over everything.
    off: [...(p.features_off ?? []).filter((k) => !on.includes(k)), ...off],
  };
}

/** What a profile gives before anyone's own switches: the "as profile" line on the People page. */
export function profileDefaults(profile: AccessProfile | null, ownTier: Tier): FeatureKey[] {
  const { tier, on, off } = withProfile({ tier: ownTier, status: 'active', features_on: [], features_off: [], ai_multiplier: null, profile });
  return effectiveFeatures(tier, on, off);
}

export function resolveAccess(row: AccessRow | null, disabledFlags: readonly string[] = [], now: number = Date.now()): Access {
  const { tier, on, off } = withProfile(row);
  if (row?.status === 'suspended') return { tier, status: 'suspended', features: [], aiMultiplier: 0, boostUntil: null, baseMultiplier: 0 };
  return {
    tier,
    status: 'active',
    features: effectiveFeatures(tier, on, off, disabledFlags),
    ...multiplierOf(tier, row, now),
  };
}

/** What `GET people/me` answers: enough for a client to hide what is off, nothing else. */
export type ClientAccess = { status: AccessStatus; features: FeatureKey[] };

/** Reads a server answer; null when it isn't one. Keys this version doesn't know are dropped. */
export function parseClientAccess(value: unknown): ClientAccess | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as { status?: unknown; features?: unknown };
  if ((v.status !== 'active' && v.status !== 'suspended') || !Array.isArray(v.features)) return null;
  return { status: v.status, features: v.features.filter(isFeatureKey) };
}

/**
 * Whether a client shows a feature. Unknown access counts as an account with
 * no row, so nothing appears that is then taken away. An own AI key changes
 * nothing: it would be a way around the switch.
 */
export function showsFeature(access: ClientAccess | null, key: FeatureKey): boolean {
  return (access?.features ?? TIER_DEFAULTS[DEFAULT_TIER].features).includes(key);
}

/** Whether a client mentions AI at all: its settings, setup step and wording. */
export function showsAnyAi(access: ClientAccess | null): boolean {
  return AI_FEATURES.some((k) => showsFeature(access, k));
}

export type AccessDenial = 'paused' | 'feature_off';

/** Null when allowed; otherwise why. Servers answer 503 `{ error: 'disabled', access }`. */
export function accessDenial(access: Access, feature: FeatureKey): AccessDenial | null {
  if (access.status === 'suspended') return 'paused';
  return access.features.includes(feature) ? null : 'feature_off';
}

/** Which feature an ai-task task needs. Unknown tasks need plans (the strictest AI key). */
export function featureForAiTask(taskId: string): FeatureKey {
  if (taskId === 'narrate') return 'ai.narrate';
  if (taskId === 'chat') return 'ai.ask';
  return 'ai.plans';
}
