import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { registeredRule, RULE_LABEL, type CoachingRule } from '@/coaching/reason';
import { renderTrainingRules, TRAINING_RULES } from '@/contracts/coaching/training-rules';

const DOC = 'docs/decisions/TRAINING-RULES.md';

describe('training rules register', () => {
  it('the doc is what the code says (UPDATE_RULES=1 rewrites it)', () => {
    const want = renderTrainingRules();
    if (process.env.UPDATE_RULES) writeFileSync(DOC, want);
    expect(readFileSync(DOC, 'utf8').replace(/\r\n/g, '\n')).toBe(want);
  });

  it('every rule has a unique id, a reason and a source', () => {
    expect(new Set(TRAINING_RULES.map((r) => r.id)).size).toBe(TRAINING_RULES.length);
    for (const r of TRAINING_RULES) {
      expect(r.why.length).toBeGreaterThan(0);
      expect(r.sources.length).toBeGreaterThan(0);
      // A pattern in one log, or convention, is never more than C on its own.
      if (r.sources.every((s) => s.basis === 'log' || s.basis === 'convention')) expect(r.grade).toBe('C');
    }
  });

  it('every weight reason the app gives is written down', () => {
    const none = ['first-time', 'readiness', 'deload', 'plateau-reset', 'coach', 'plateau', 'return-after-break'];
    for (const rule of Object.keys(RULE_LABEL)) {
      if (!none.includes(rule)) expect(registeredRule(rule as CoachingRule), rule).not.toBeNull();
    }
  });
});
