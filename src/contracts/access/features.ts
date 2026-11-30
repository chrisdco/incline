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
  // Uncapped by tier: the quota ceiling (100) is the clamp; the global breaker still applies.
  owner: { features: ALL, aiMultiplier: 100 },
  staff: { features: ALL, aiMultiplier: 5 },
  tester: { features: ALL, aiMultiplier: 5 },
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
};

export type Access = {
  tier: Tier;
  status: AccessStatus;
  /** Empty when suspended. */
  features: FeatureKey[];
  /** Multiplies AI daily quotas; 0 when suspended. */
  aiMultiplier: number;
};

export function resolveAccess(row: AccessRow | null, disabledFlags: readonly string[] = []): Access {
  const tier = isTier(row?.tier) ? row.tier : DEFAULT_TIER;
  if (row?.status === 'suspended') return { tier, status: 'suspended', features: [], aiMultiplier: 0 };
  const custom = Number(row?.ai_multiplier);
  return {
    tier,
    status: 'active',
    features: effectiveFeatures(tier, row?.features_on ?? [], row?.features_off ?? [], disabledFlags),
    aiMultiplier: Number.isFinite(custom) && custom > 0 ? Math.min(custom, 100) : TIER_DEFAULTS[tier].aiMultiplier,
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
