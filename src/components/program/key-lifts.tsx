import { Pressable, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';

import { Body, Caption } from '@/components/common/text';
import { FlushGroup, Section } from '@/components/layout';
import { KEY_LIFT_STATUS_COPY, type KeyLiftProgress } from '@/contracts/plans/plan-goal';
import { kgToDisplay, weightLabel } from '@/lib/units';
import { useSettings } from '@/store/settings-store';
import { cn } from '@/lib/cn';
import type { Unit } from '@/db/types';

type Row = KeyLiftProgress & { exerciseId: number | null };

const fmt = (kg: number, unit: Unit) => `${Math.round(kgToDisplay(kg, unit))} ${weightLabel(unit)}`;

/** "Est. 1RM 112 kg · target 120 kg": the numbers behind the status. */
export function keyLiftLine(l: KeyLiftProgress, unit: Unit): string {
  if (l.status === 'no_data') return 'Log it to start tracking';
  const best = l.bestE1rm ?? l.startE1rm;
  const head = best ? `Est. 1RM ${fmt(best, unit)}` : '';
  return l.targetE1rm ? `${head} · target ${fmt(l.targetE1rm, unit)}` : head;
}

/**
 * The plan's key lifts against their targets (PLANS.md §2). Plain rows with a
 * thin bar, like the muscle rows: a list, not a card (SYSTEM.md "Content
 * treatment"). Behind is muted, never red.
 */
export function KeyLiftsSection({ lifts, endsOn }: { lifts: readonly Row[]; endsOn: number }) {
  const unit = useSettings((s) => s.unit);
  const router = useRouter();
  if (!lifts.length) return null;
  const by = new Date(endsOn).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  return (
    <Section title="Key lifts" action={<Caption>by {by}</Caption>}>
      <FlushGroup>
        {lifts.map((l) => (
          <Pressable
            key={l.key}
            disabled={!l.exerciseId}
            onPress={() => l.exerciseId && router.push(`/exercise/${l.exerciseId}` as Href)}
            accessibilityRole="button"
            accessibilityLabel={`${l.name}, ${KEY_LIFT_STATUS_COPY[l.status]}`}
            className="py-3 active:opacity-70">
            <View className="flex-row items-baseline justify-between gap-3">
              <Body className="flex-1 font-medium text-foreground" numberOfLines={1}>{l.name}</Body>
              <Caption className={cn(l.status === 'ahead' || l.status === 'reached' || l.status === 'on_track' ? 'text-primary-text' : 'text-muted-foreground')}>
                {KEY_LIFT_STATUS_COPY[l.status]}
              </Caption>
            </View>
            <Caption className="mt-0.5 tabular-nums">{keyLiftLine(l, unit)}</Caption>
            {l.fraction !== null ? (
              <View className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                <View className="h-full rounded-full bg-primary" style={{ width: `${Math.round(l.fraction * 100)}%` }} />
              </View>
            ) : null}
          </Pressable>
        ))}
      </FlushGroup>
      <Caption className="mt-2 px-1">Estimated 1RM from your best working set. On track means at or above a straight line from where you started to the target.</Caption>
    </Section>
  );
}
