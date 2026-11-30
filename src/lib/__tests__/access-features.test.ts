import { describe, expect, it } from 'vitest';

import {
  FEATURES,
  accessDenial,
  effectiveFeatures,
  featureForAiTask,
  resolveAccess,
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

  it('keeps friends off MCP and plans by default', () => {
    const f = effectiveFeatures('friend');
    expect(f).toContain('ai.ask');
    expect(f).not.toContain('mcp');
    expect(f).not.toContain('ai.plans');
  });

  it('adds on, removes off, and ignores unknown keys', () => {
    const f = effectiveFeatures('free', ['mcp', 'nope'], ['social.feed']);
    expect(f).toContain('mcp');
    expect(f).not.toContain('social.feed');
    expect(f).not.toContain('nope');
  });

  it('applies global feature switches, including prefixes', () => {
    expect(effectiveFeatures('owner', [], [], ['feature:mcp'])).not.toContain('mcp');
    const noAi = effectiveFeatures('owner', [], [], ['feature:ai.*']);
    expect(noAi.some((k) => k.startsWith('ai.'))).toBe(false);
    expect(noAi).toContain('mcp');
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
    expect(accessDenial(resolveAccess(row({})), 'ai.ask')).toBeNull();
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
