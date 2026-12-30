import { useEffect, useRef } from 'react';
import { View } from 'react-native';

import { Body, Caption } from '@/components/common/text';
import { Section } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { planSuggestions, type PlanSuggestion } from '@/contracts/plans/plan-adapt';
import { getTodayReadiness } from '@/coaching/readiness-store';
import type { ActivePlanOverview } from '@/db/queries/programs';
import { useDbQuery, useProgressionReview } from '@/hooks/use-data';
import { track } from '@/lib/telemetry/track';
import { usePlanShiftActions } from './plan-shift-actions';

/**
 * Plan suggestions (PLANS.md §4b, contracts/plans/plan-adapt): a lighter week
 * for program-wide fatigue, "hold until the deload" when it's next, a lighter
 * session when they chose to go lighter today. Nothing changes until the person taps Apply;
 * Apply and Dismiss both have Undo.
 */
export function PlanSuggestions({ overview }: { overview: ActivePlanOverview }) {
  const { data: review } = useProgressionReview();
  const { data: readiness } = useDbQuery(['kv'], ['todayReadiness'], () => getTodayReadiness());
  const actions = usePlanShiftActions();
  const list = planSuggestions({
    overview,
    adjust: overview.adjustments,
    stalls: (review?.findings ?? []).filter((f) => f.status === 'open').map((f) => ({ name: f.name, cause: f.cause })),
    readiness: readiness ?? null,
  });
  if (!list.length) return null;
  return (
    <Section title="Suggested">
      <View className="gap-3">
        {list.map((s) => (
          <SuggestionCard
            key={s.id}
            s={s}
            onApply={() => {
              track('plan_suggestion', { kind: s.kind, action: 'applied', rules: s.rulesVersion });
              actions.light(s.light ?? [], true, s.kind === 'light_today' ? 'Today is lighter: half the sets' : 'This week is lighter: half the sets');
            }}
            onDismiss={() => {
              track('plan_suggestion', { kind: s.kind, action: 'dismissed', rules: s.rulesVersion });
              actions.dismiss(s.id);
            }}
          />
        ))}
      </View>
    </Section>
  );
}

function SuggestionCard({ s, onApply, onDismiss }: { s: PlanSuggestion; onApply: () => void; onDismiss: () => void }) {
  // Counted once per suggestion per mount, so the rules can be judged by take-up.
  const seen = useRef(false);
  useEffect(() => {
    if (seen.current) return;
    seen.current = true;
    track('plan_suggestion', { kind: s.kind, action: 'shown', rules: s.rulesVersion });
  }, [s.kind, s.rulesVersion]);
  return (
    <Card className="gap-2 p-4">
      <Body className="font-semibold text-foreground">{s.title}</Body>
      <Caption>{s.body}</Caption>
      <View className="mt-1 flex-row gap-2">
        {s.light ? (
          <Button size="sm" onPress={onApply}>
            {s.kind === 'light_today' ? 'Make today lighter' : 'Lighter week'}
          </Button>
        ) : null}
        <Button size="sm" variant="ghost" onPress={onDismiss}>
          {s.light ? 'Not now' : 'Got it'}
        </Button>
      </View>
    </Card>
  );
}
