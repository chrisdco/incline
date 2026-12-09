import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';

import { Body, Caption } from '@/components/common/text';
import { Section, StatBlock } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { BODY_TREND_COPY, bandLine, stepsLine, type BodyTrend } from '@/contracts/plans/arcs';
import type { BodyGoal } from '@/contracts/plans/plan-goal';
import { healthSnapshotQuery } from '@/health/query';
import { kgToDisplay, weightLabel } from '@/lib/units';
import { useSettings } from '@/store/settings-store';
import type { Unit } from '@/db/types';

const num = (kg: number, unit: Unit, digits = 1) => `${(Math.round(kgToDisplay(kg, unit) * 10 ** digits) / 10 ** digits).toFixed(digits)}`;

/**
 * The arc's body side (PLANS.md §12): bodyweight trend against the goal's
 * weekly range, and the daily walk when the plan has one. Stats sit in a
 * card (SYSTEM.md "Content treatment"); the range is always spelled out.
 */
export function PlanBodySection({
  bodyGoal,
  trend,
  stepsGoal,
}: {
  bodyGoal: BodyGoal | null;
  trend: BodyTrend | null;
  stepsGoal: number | null;
}) {
  const unit = useSettings((s) => s.unit);
  const healthOn = useSettings((s) => s.healthConnectEnabled);
  const router = useRouter();
  const { data: health } = useQuery({ ...healthSnapshotQuery, enabled: healthOn && stepsGoal != null });
  if (!bodyGoal && stepsGoal == null) return null;
  const u = weightLabel(unit);

  return (
    <Section title={bodyGoal ? 'Bodyweight' : 'Daily habit'}>
      {bodyGoal && trend ? (
        <Card>
          <Body className="font-medium text-foreground">{BODY_TREND_COPY[bodyGoal][trend.status]}</Body>
          <Caption className="mt-0.5">Target {bandLine(bodyGoal)}</Caption>
          {trend.status === 'no_data' ? (
            <View className="mt-3 gap-2">
              <Caption>
                {trend.weighIns === 0
                  ? 'No weigh-ins since the plan started.'
                  : `${trend.weighIns} weigh-in${trend.weighIns === 1 ? '' : 's'} so far; the trend needs 3 over a week.`}
              </Caption>
              <Button variant="tonal" onPress={() => router.push('/bodyweight' as Href)}>
                Log weight
              </Button>
            </View>
          ) : (
            <View className="mt-3 flex-row">
              <StatBlock label="Start" value={trend.startKg != null ? num(trend.startKg, unit) : '–'} sub={u} />
              <StatBlock label="Last 7 days" value={trend.currentKg != null ? num(trend.currentKg, unit) : '–'} sub={u} />
              <StatBlock
                label="Per week"
                value={trend.weeklyKg != null ? `${trend.weeklyKg > 0 ? '+' : trend.weeklyKg < 0 ? '−' : ''}${num(Math.abs(trend.weeklyKg), unit, 2)}` : '–'}
                sub={u}
              />
            </View>
          )}
        </Card>
      ) : null}
      {stepsGoal != null ? (
        <View className={bodyGoal ? 'mt-3 px-1' : 'px-1'}>
          <Body className="text-foreground">{stepsLine(healthOn ? health?.stepsToday ?? null : null, stepsGoal)}</Body>
          {!healthOn ? <Caption className="mt-0.5">Connect Health Connect in Settings to count steps here.</Caption> : null}
        </View>
      ) : null}
    </Section>
  );
}
