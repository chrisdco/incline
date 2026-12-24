import { describe, expect, it } from 'vitest';

import type { FeaturePackV1 } from '@/contracts/narrate/feature-pack';
import { validateNarrationResponse } from '@/contracts/narrate/narration';

function pack(delta: number, body: string, reasonText = 'Top of range; add 2.5 kg'): FeaturePackV1 {
  return {
    version: 'FeaturePackV1',
    ruleVersion: 'test',
    unit: 'metric',
    surface: 'post_session',
    insights: [
      { id: 'volume-trend', kind: 'volume_trend', severity: 'info', title: 'Volume', body },
      { id: 'pr', kind: 'pr', severity: 'success', title: 'New bench PR', body: 'Bench 100 kg × 5, up from 97.5 kg' },
    ],
    suggestions: [
      { exerciseName: 'Bench Press', weight: 102.5, reps: 5, targetSets: 3, reasonCode: 'hit_rep_range_increase_load', reasonText },
    ],
    aggregates: { volumeDeltaPct: delta, sessionsThisWeek: 3, weeklyStreak: 4, prCount: 1 },
  };
}
const DOWN = pack(-18, 'Volume -18% vs last week');
const UP = pack(12, 'Volume +12% vs last week');

const ok = (text: string, p: FeaturePackV1) =>
  validateNarrationResponse({ headline: 'Session recap', paragraphs: [text], citedInsightIds: [] }, p).ok;

describe('recap direction check', () => {
  it.each<[string, FeaturePackV1]>([
    ['Volume was 18% lighter than last week.', DOWN],
    ['Volume fell -18%.', DOWN],
    ['Volume dropped by 18%, and that is fine.', DOWN],
    ['You did 18% less volume this week.', DOWN],
    ['Down 18% on last week, but you still hit a bench PR.', DOWN],
    ['Last week was 18% heavier.', DOWN],
    ['A lighter session, with 3 sets of 5 to come.', DOWN],
    ['Volume did not go up this week.', DOWN],
    ['Next week, aim to bring volume back up.', DOWN],
    ['Volume is up 12% on last week.', UP],
    ['You added 12% volume.', UP],
    ['That is a 12% increase in volume.', UP],
    ['Volume is climbing, so keep it up.', UP],
    ['You moved 12% more than last week.', UP],
    ['Bench went up from 97.5 to 100 kg.', UP],
    ['Add 2.5 kg next time.', UP],
    ['Bench is up to 100 kg for 5 reps.', UP],
    ['Your lower body work was solid across 3 sessions.', UP],
  ])('keeps the true sentence: %s', (text, p) => {
    expect(ok(text, p)).toBe(true);
  });

  it.each<[string, FeaturePackV1]>([
    ['Volume was 18% heavier than last week.', DOWN],
    ['Volume is up 18%.', DOWN],
    ['Volume went up by 18 percent.', DOWN],
    ['You did 18% more volume this week.', DOWN],
    ['Volume +18% on last week.', DOWN],
    ['Volume is climbing.', DOWN],
    ['That was a heavier session than last week.', DOWN],
    ['Last week was 18% lighter.', DOWN],
    ['Volume fell 12%.', UP],
    ['You did 12% fewer reps.', UP],
    ['A 12% drop in volume.', UP],
    ['Volume is down this week.', UP],
    ['Bench is down from 97.5 kg.', UP],
    ['Bench went up from 100 to 97.5 kg.', UP],
    ['Drop 2.5 kg next time.', UP],
    // Not in the pack either way, so the rule text stays.
    ['You trained 3 more sessions than last week.', UP],
    ['Volume was not up 12%.', UP],
  ])('rejects the wrong direction: %s', (text, p) => {
    expect(ok(text, p)).toBe(false);
  });
});
