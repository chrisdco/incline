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
] as const;
export type FeatureKey = (typeof FEATURES)[number];

export type AccessStatus = 'active' | 'suspended';

const ALL: readonly FeatureKey[] = FEATURES;
const SOCIAL: readonly FeatureKey[] = ['social.feed', 'social.follow', 'share.copy'];

/** Defaults per tier (ACCESS.md table). Tune here; overrides live per account. */
export const TIER_DEFAULTS: Record<Tier, { features: readonly FeatureKey[]; aiMultiplier: number }> = {
  // Sized for a handful of people on free model pools (AI-USAGE.md); an account's own ai_multiplier overrides.
  owner: { features: ALL, aiMultiplier: 4 },
  staff: { features: ALL, aiMultiplier: 2 },
  tester: { features: ALL, aiMultiplier: 1 },
  friend: { features: ['ai.ask', 'ai.narrate', ...SOCIAL], aiMultiplier: 1 },
  free: { features: ['ai.narrate', ...SOCIAL], aiMultiplier: 0.5 },
  pro: { features: ALL, aiMultiplier: 3 },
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

export function resolveAccess(row: AccessRow | null, disabledFlags: readonly string[] = [], now: number = Date.now()): Access {
  const tier = isTier(row?.tier) ? row.tier : DEFAULT_TIER;
  if (row?.status === 'suspended') return { tier, status: 'suspended', features: [], aiMultiplier: 0, boostUntil: null, baseMultiplier: 0 };
  return {
    tier,
    status: 'active',
    features: effectiveFeatures(tier, row?.features_on ?? [], row?.features_off ?? [], disabledFlags),
    ...multiplierOf(tier, row, now),
  };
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
