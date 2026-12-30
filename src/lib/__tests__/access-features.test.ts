import { describe, expect, it } from 'vitest';

import {
  AI_FEATURES,
  FEATURES,
  TIERS,
  accessDenial,
  effectiveFeatures,
  featureForAiTask,
  parseClientAccess,
  resolveAccess,
  showsAnyAi,
  showsFeature,
  type AccessRow,
} from '@/contracts/access/features';

const row = (over: Partial<AccessRow>): AccessRow => ({
  tier: 'friend',
  status: 'active',
  features_on: [],
  features_off: [],
  ai_multiplier: null,
  ...over,
});

describe('effectiveFeatures', () => {
  it('gives owner every feature', () => {
    expect(effectiveFeatures('owner')).toEqual([...FEATURES]);
  });

  it('gives AI to the owner alone, until someone is given a part of it', () => {
    for (const tier of TIERS.filter((t) => t !== 'owner')) {
      expect(effectiveFeatures(tier).filter((k) => AI_FEATURES.includes(k)), tier).toEqual([]);
    }
    expect(effectiveFeatures('friend', ['ai.ask']).filter((k) => AI_FEATURES.includes(k))).toEqual(['ai.ask']);
  });

  it('counts every AI key as AI', () => {
    expect(FEATURES.filter((k) => k === 'mcp' || k.startsWith('ai.'))).toEqual(AI_FEATURES);
  });

  it('adds on, removes off, and ignores unknown keys', () => {
    const f = effectiveFeatures('free', ['mcp', 'nope'], ['social.follow']);
    expect(f).toContain('mcp');
    expect(f).not.toContain('social.follow');
    expect(f).not.toContain('nope');
  });

  it('applies global feature switches, including prefixes', () => {
    expect(effectiveFeatures('owner', [], [], ['feature:mcp'])).not.toContain('mcp');
    const noAi = effectiveFeatures('owner', [], [], ['feature:ai.*']);
    expect(noAi.some((k) => k.startsWith('ai.'))).toBe(false);
    expect(noAi).toContain('mcp');
  });
});

describe('access profiles', () => {
  const profile = { tier: 'pro', features_on: ['mcp'], features_off: ['ai.ask', 'social.follow'] };

  it('takes the tier and switches from the profile', () => {
    const a = resolveAccess(row({ tier: 'free', profile }));
    expect(a.tier).toBe('pro');
    expect(a.features).toContain('mcp');
    expect(a.features).not.toContain('ai.ask');
  });

  it("lets the account's own switches win", () => {
    const a = resolveAccess(row({ profile, features_on: ['ai.ask'], features_off: ['mcp'] }));
    expect(a.features).toContain('ai.ask');
    expect(a.features).not.toContain('mcp');
    expect(a.features).not.toContain('social.follow');
  });

  it('never grants or removes owner or staff', () => {
    expect(resolveAccess(row({ profile: { ...profile, tier: 'owner' } })).tier).toBe('friend');
    const owner = resolveAccess(row({ tier: 'owner', profile }));
    expect(owner.tier).toBe('owner');
    expect(owner.features).toEqual([...FEATURES]);
  });

  it('still gives a suspended account nothing', () => {
    expect(resolveAccess(row({ status: 'suspended', profile })).features).toEqual([]);
  });
});

describe('client access', () => {
  it('reads an answer and drops unknown keys', () => {
    expect(parseClientAccess({ status: 'active', features: ['mcp', 'later'] })).toEqual({ status: 'active', features: ['mcp'] });
    expect(parseClientAccess({ status: 'nope', features: [] })).toBeNull();
    expect(parseClientAccess(null)).toBeNull();
  });

  it('shows what a new account gets until known, then only what is on', () => {
    expect(showsAnyAi(null)).toBe(false);
    expect(showsFeature(null, 'social.follow')).toBe(true);
    const a = { status: 'active' as const, features: ['ai.ask' as const] };
    expect(showsFeature(a, 'ai.plans')).toBe(false);
    expect(showsFeature(a, 'ai.ask')).toBe(true);
    expect(showsAnyAi(a)).toBe(true);
  });
});

describe('resolveAccess', () => {
  it('treats a missing row as free', () => {
    const a = resolveAccess(null);
    expect(a.tier).toBe('free');
    expect(a.features).not.toContain('ai.ask');
    expect(a.aiMultiplier).toBe(0.5);
  });

  it('falls back to free on an unknown tier', () => {
    expect(resolveAccess(row({ tier: 'admin' })).tier).toBe('free');
  });

  it('suspends everything', () => {
    const a = resolveAccess(row({ tier: 'owner', status: 'suspended' }));
    expect(a.features).toEqual([]);
    expect(accessDenial(a, 'ai.narrate')).toBe('paused');
  });

  it('uses a custom multiplier when set, clamped to 100', () => {
    expect(resolveAccess(row({ ai_multiplier: 2 })).aiMultiplier).toBe(2);
    expect(resolveAccess(row({ ai_multiplier: 500 })).aiMultiplier).toBe(100);
    expect(resolveAccess(row({ ai_multiplier: 0 })).aiMultiplier).toBe(1);
  });

  it('denies a feature that is off', () => {
    expect(accessDenial(resolveAccess(row({})), 'mcp')).toBe('feature_off');
    expect(accessDenial(resolveAccess(row({})), 'ai.ask')).toBe('feature_off');
    expect(accessDenial(resolveAccess(row({ features_on: ['ai.ask'] })), 'ai.ask')).toBeNull();
  });
});

describe('featureForAiTask', () => {
  it('maps tasks to features', () => {
    expect(featureForAiTask('narrate')).toBe('ai.narrate');
    expect(featureForAiTask('chat')).toBe('ai.ask');
    expect(featureForAiTask('plan_build')).toBe('ai.plans');
    expect(featureForAiTask('template_edit')).toBe('ai.plans');
  });
});
