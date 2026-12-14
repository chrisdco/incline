import { Pressable, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';

import { Body, Caption } from '@/components/common/text';
import { FlushGroup, Section } from '@/components/layout';
import { KEY_LIFT_STATUS_COPY } from '@/contracts/plans/plan-goal';
import { planHeadline } from '@/contracts/plans/plan-overview';
import { useActivePlanOverview } from '@/hooks/use-data';
import { cn } from '@/lib/cn';
import { useSettings } from '@/store/settings-store';

import { keyLiftLine } from './key-lifts';

const DAY = 86_400_000;

/**
 * Workout summary (PLANS.md §12): where this session leaves the active plan,
 * "Build, week 2 of 6: 3 of 4 sessions this week", and the plan's key lifts
 * trained today with their on-track status. Only for a workout inside the
 * plan's window; an older summary is history and shows nothing.
 */
export function PlanAfterSession({ startedAt, exerciseIds }: { startedAt: number; exerciseIds: readonly number[] }) {
  const router = useRouter();
  const unit = useSettings((s) => s.unit);
  const { data: plan } = useActivePlanOverview();
  if (!plan || startedAt < plan.startedAt || startedAt >= plan.endsOn + DAY) return null;
  const trained = new Set(exerciseIds);
  const lifts = plan.keyLifts.filter((l) => l.exerciseId !== null && trained.has(l.exerciseId));
  return (
    <Section title={plan.programName} action={<Caption>Plan</Caption>}>
      <Pressable
        onPress={() => router.push(`/program/${plan.programId}` as Href)}
        accessibilityRole="button"
        className="py-1 active:opacity-70">
        <Body className="text-foreground">{planHeadline(plan)}</Body>
      </Pressable>
      {lifts.length ? (
        <FlushGroup>
          {lifts.map((l) => (
            <View key={l.key} className="py-3">
              <View className="flex-row items-baseline justify-between gap-3">
                <Body className="flex-1 font-medium text-foreground" numberOfLines={1}>{l.name}</Body>
                <Caption className={cn(l.status === 'ahead' || l.status === 'reached' || l.status === 'on_track' ? 'text-primary-text' : 'text-muted-foreground')}>
                  {KEY_LIFT_STATUS_COPY[l.status]}
                </Caption>
              </View>
              <Caption className="mt-0.5 tabular-nums">{keyLiftLine(l, unit)}</Caption>
            </View>
          ))}
        </FlushGroup>
      ) : null}
    </Section>
  );
}
