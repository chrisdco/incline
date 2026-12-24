import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useShallow } from 'zustand/react/shallow';

import { Chip } from '@/components/common/chip';
import { Body, Caption, Text } from '@/components/common/text';
import { Section } from '@/components/layout';
import { ScreenHeader } from '@/components/layout/screen-header';
import { Tappable } from '@/components/ui/tappable';
import { useToast } from '@/components/ui/toast';
import { PLACEHOLDER_COLOR } from '@/constants/config';
import { addBodyMeasurement, addBodyweightEntry, getBodyMeasurements, getBodyweightEntries } from '@/db/queries';
import { BODY_METRICS, type BodyMetric } from '@/db/types';
import { useDbQuery } from '@/hooks/use-data';
import { useHaptics } from '@/hooks/use-haptics';
import { BODY_METRIC_LABELS, bodyMetricToDisplay, bodyMetricUnit } from '@/lib/body-metrics';
import { cleanDecimalInput } from '@/lib/decimal-input';
import { SCREEN_CONTENT } from '@/lib/layout';
import { TABLES } from '@/lib/query-keys';
import { useSettings } from '@/store/settings-store';

const DAY = 86_400_000;
const WHEN = [
  { days: 0, label: 'Today' },
  { days: 1, label: 'Yesterday' },
  { days: 2, label: '2 days ago' },
] as const;

async function latest(metric: BodyMetric): Promise<{ metric: BodyMetric; value: number; recordedAt: number } | null> {
  if (metric === 'bodyweight') {
    const [e] = await getBodyweightEntries(1);
    return e ? { metric, value: e.weight, recordedAt: e.recordedAt } : null;
  }
  const [e] = await getBodyMeasurements(metric, 1);
  return e ? { metric, value: e.value, recordedAt: e.recordedAt } : null;
}

function ago(at: number, now: number): string {
  const d = Math.floor((now - at) / DAY);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
}

/**
 * Log a weigh-in or a measurement. A page, not a dialog over the keyboard
 * (the dialog's Save sat under the keyboard on Android): the number is at
 * the top, the keypad below, Save in the header where the keyboard can't
 * reach it. Same pattern as Apple Health "Add Data" and Hevy's measurement
 * log; last value shown as the hint (MacroFactor), back-dating for a missed day.
 */
export default function LogMeasurementScreen() {
  const router = useRouter();
  const { toast } = useToast();
  const { impact } = useHaptics();
  const params = useLocalSearchParams<{ metric?: string }>();
  const { unit, enabledBodyMetrics } = useSettings(useShallow((s) => ({ unit: s.unit, enabledBodyMetrics: s.enabledBodyMetrics })));
  const metrics = BODY_METRICS.filter((m) => enabledBodyMetrics.includes(m));
  const [metric, setMetric] = useState<BodyMetric>(() => (BODY_METRICS as readonly string[]).includes(params.metric ?? '') ? (params.metric as BodyMetric) : metrics[0] ?? 'bodyweight');
  const [text, setText] = useState('');
  const [daysAgo, setDaysAgo] = useState(0);
  const [saving, setSaving] = useState(false);
  const [now] = useState(() => Date.now());
  const { data: last } = useDbQuery(TABLES.progress, ['bodyLatest', metric], () => latest(metric));

  const label = bodyMetricUnit(metric, unit);
  const value = parseFloat(text.replace(',', '.'));
  const valid = Number.isFinite(value) && value > 0;
  const lastShown = last && last.metric === metric ? Math.round(bodyMetricToDisplay(metric, last.value, unit) * 10) / 10 : null;

  const save = async () => {
    if (!valid || saving) return;
    setSaving(true);
    const at = daysAgo === 0 ? Date.now() : Date.now() - daysAgo * DAY;
    const ok = await (metric === 'bodyweight' ? addBodyweightEntry(value, label, at) : addBodyMeasurement(metric, value, label, at)).then(
      () => true,
      () => false,
    );
    setSaving(false);
    if (!ok) {
      toast({ title: 'Could not save it', description: 'Try again in a moment.', variant: 'destructive' });
      return;
    }
    impact();
    toast({ title: `${BODY_METRIC_LABELS[metric]} logged`, variant: 'success' });
    router.back();
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <ScreenHeader
        title={`Log ${BODY_METRIC_LABELS[metric].toLowerCase()}`}
        right={
          <Tappable
            onPress={() => void save()}
            disabled={!valid || saving}
            pressedOpacity={0.6}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Save"
            accessibilityState={{ disabled: !valid || saving }}
            className="px-3 py-2">
            <Body className={valid ? 'font-semibold text-primary-text' : 'font-semibold text-muted-foreground'}>Save</Body>
          </Tappable>
        }
      />
      <ScrollView contentContainerStyle={SCREEN_CONTENT} keyboardShouldPersistTaps="handled">
        {metrics.length > 1 ? (
          <View className="flex-row flex-wrap gap-1.5">
            {metrics.map((m) => (
              <Chip key={m} size="sm" label={BODY_METRIC_LABELS[m]} selected={metric === m} onPress={() => setMetric(m)} />
            ))}
          </View>
        ) : null}

        <View className="mt-8 flex-row items-baseline justify-center gap-2">
          <TextInput
            value={text}
            onChangeText={(t) => setText(cleanDecimalInput(t))}
            placeholder={lastShown !== null ? String(lastShown) : '0'}
            placeholderTextColor={PLACEHOLDER_COLOR}
            keyboardType="decimal-pad"
            returnKeyType="done"
            onSubmitEditing={() => void save()}
            autoFocus
            maxLength={6}
            accessibilityLabel={`${BODY_METRIC_LABELS[metric]} in ${label}`}
            className="min-w-24 text-center text-5xl font-bold tabular-nums text-foreground"
          />
          <Text className="text-xl font-medium text-muted-foreground">{label}</Text>
        </View>
        <Caption className="mt-2 text-center">
          {last && lastShown !== null ? `Last: ${lastShown} ${label}, ${ago(last.recordedAt, now)}` : 'Your first entry'}
        </Caption>

        <Section title="When">
          <View className="flex-row flex-wrap gap-1.5">
            {WHEN.map((w) => (
              <Chip key={w.days} size="sm" label={w.label} selected={daysAgo === w.days} onPress={() => setDaysAgo(w.days)} />
            ))}
          </View>
        </Section>
      </ScrollView>
    </SafeAreaView>
  );
}
