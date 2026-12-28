import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRouter, type Href } from 'expo-router';
import { Plus, ChevronDown, BarChart3, Settings2, Trash2 } from 'lucide-react-native';
import { Icon } from '@/components/common/icon';

import { Body, Caption, Text } from '@/components/common/text';
import { Button } from '@/components/ui/button';
import { Tappable } from '@/components/ui/tappable';
import { Dialog } from '@/components/ui/dialog';
import { Chip } from '@/components/common/chip';
import { EmptyState, ErrorState } from '@/components/common/states';
import { ListGroup, Num, Section } from '@/components/layout';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/toast';
import { useHaptics } from '@/hooks/use-haptics';
import { SeriesAreaChart } from '@/components/progress/series-area-chart';
import {
  getBodyweightEntries,
  deleteBodyweightEntry,
  getBodyMeasurements,
  deleteBodyMeasurement,
  restoreBodyweightEntry,
  restoreBodyMeasurement,
} from '@/db/queries';
import { useSettings } from '@/store/settings-store';
import { useShallow } from 'zustand/react/shallow';
import {
  BODY_METRIC_LABELS,
  bodyEntriesForDisplay,
  bodyMetricUnit,
  type CanonicalBodyEntry,
} from '@/lib/body-metrics';
import { useDbQuery } from '@/hooks/use-data';
import { TABLES } from '@/lib/query-keys';
import { IconButton } from '@/components/ui/icon-button';
import { motionControl } from '@/styles/motion';
import { SCREEN_CONTENT } from '@/lib/layout';
import { spreadPoints } from '@/lib/chart-fit';
import { cn } from '@/lib/cn';
import { BODY_METRICS, type BodyMetric } from '@/db/types';

/** More points than this are closer than two pixels on a phone. */
const MAX_CHART_POINTS = 180;
/** History rows drawn at first and per "Show more". */
const HISTORY_PAGE = 60;

interface HistoryRow {
  id: number;
  value: number;
  unit: string;
  recordedAt: number;
  source: 'bodyweight' | 'measurement';
}

/** Canonical rows (kg / cm) for one metric; the unit is applied at render. */
async function loadBodyEntries(metric: BodyMetric): Promise<{ metric: BodyMetric; rows: CanonicalBodyEntry[] }> {
  if (metric === 'bodyweight') {
    const data = await getBodyweightEntries();
    return { metric, rows: data.map((e) => ({ id: e.id, value: e.weight, recordedAt: e.recordedAt })) };
  }
  const data = await getBodyMeasurements(metric);
  return { metric, rows: data.map((e) => ({ id: e.id, value: e.value, recordedAt: e.recordedAt })) };
}

type TimeRange = '1m' | '3m' | '6m' | '1y' | 'all';

const TIME_RANGES: { value: TimeRange; label: string }[] = [
  { value: '1m', label: 'Last month' },
  { value: '3m', label: 'Last 3 months' },
  { value: '6m', label: 'Last 6 months' },
  { value: '1y', label: 'Last year' },
  { value: 'all', label: 'All time' },
];

function getRangeMs(range: TimeRange): number {
  switch (range) {
    case '1m':
      return 30 * 24 * 60 * 60 * 1000;
    case '3m':
      return 90 * 24 * 60 * 60 * 1000;
    case '6m':
      return 180 * 24 * 60 * 60 * 1000;
    case '1y':
      return 365 * 24 * 60 * 60 * 1000;
    case 'all':
      return Infinity;
  }
}

function MiniChart({
  title,
  data,
  unitLabel,
}: {
  title: string;
  data: HistoryRow[];
  unitLabel: string;
}) {
  if (data.length < 2) {
    return (
      <View className="mt-4 items-center justify-center rounded-2xl border border-border/60 bg-card px-4 py-10">
        <Icon icon={BarChart3} size={36} color="muted-foreground" />
        <Body className="mt-3 text-muted-foreground">
          {data.length === 1 ? 'One entry so far. Log another to see a trend' : 'Nothing logged in this period'}
        </Body>
      </View>
    );
  }

  const points = spreadPoints([...data].reverse(), MAX_CHART_POINTS).map((e) => ({
    value: e.value,
    label: new Date(e.recordedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
  }));

  return (
    <View className="mt-4">
      <SeriesAreaChart
        title={title}
        points={points}
        formatValue={(v) => `${v.toFixed(1)} ${unitLabel}`}
        height={150}
      />
    </View>
  );
}

function TimeRangeDropdown({ value, onChange }: { value: TimeRange; onChange: (v: TimeRange) => void }) {
  const [open, setOpen] = useState(false);
  const label = TIME_RANGES.find((r) => r.value === value)?.label ?? value;

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`Time range: ${label}`}
        className="flex-row items-center gap-1"
        style={{ minHeight: motionControl.minHeight }}>
        <Text className="text-sm font-medium text-primary-text">{label}</Text>
        <Icon icon={ChevronDown} size={14} color="primary" />
      </Pressable>

      <Dialog open={open} onOpenChange={setOpen} title="Time range">
        <View className="gap-1 py-2">
          {TIME_RANGES.map((r) => (
            <Pressable
              key={r.value}
              onPress={() => {
                onChange(r.value);
                setOpen(false);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: value === r.value }}
              className={cn('rounded-xl px-4 py-3', value === r.value ? 'bg-primary/15' : 'active:bg-muted')}>
              <Body className={cn(value === r.value ? 'font-semibold text-primary-text' : 'text-foreground')}>
                {r.label}
              </Body>
            </Pressable>
          ))}
        </View>
      </Dialog>
    </>
  );
}

export default function MeasurementsScreen() {
  const navigation = useNavigation();
  const { toast } = useToast();
  const { impact } = useHaptics();
  const { unit, enabledBodyMetrics, toggleBodyMetric } = useSettings(useShallow((s) => ({ unit: s.unit, enabledBodyMetrics: s.enabledBodyMetrics, toggleBodyMetric: s.toggleBodyMetric })));

  const visibleMetrics = useMemo(
    () => BODY_METRICS.filter((m) => enabledBodyMetrics.includes(m)),
    [enabledBodyMetrics],
  );

  const [metric, setMetric] = useState<BodyMetric>(() => visibleMetrics[0] ?? 'bodyweight');
  const [timeRange, setTimeRange] = useState<TimeRange>('3m');
  const [manageOpen, setManageOpen] = useState(false);
  const router = useRouter();
  // A page, not a dialog: the keyboard can't cover Save (log-measurement.tsx).
  const openLog = useCallback(() => router.push(`/log-measurement?metric=${metric}` as Href), [router, metric]);

  useEffect(() => {
    if (!visibleMetrics.includes(metric)) {
      setMetric(visibleMetrics[0] ?? 'bodyweight');
    }
  }, [visibleMetrics, metric]);

  // Stored rows are canonical; a unit switch only re-renders (#144). The
  // query refetches on its own after add/delete (table invalidation, §11).
  const { data: loaded, error, refetch } = useDbQuery(TABLES.progress, ['bodyEntries', metric], () => loadBodyEntries(metric));
  const entries = useMemo<HistoryRow[]>(() => {
    // keepPreviousData can briefly hold the last metric's rows: never label them as this one.
    if (!loaded || loaded.metric !== metric) return [];
    const source = metric === 'bodyweight' ? 'bodyweight' : 'measurement';
    return bodyEntriesForDisplay(loaded.rows, metric, unit).map((e) => ({ ...e, source }));
  }, [loaded, metric, unit]);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <View className="flex-row items-center">
          <IconButton icon={Settings2} size={20} accessibilityLabel="Manage metrics" onPress={() => setManageOpen(true)} />
          <IconButton icon={Plus} size={22} accessibilityLabel="Add measurement" onPress={() => openLog()} />
        </View>
      ),
    });
  }, [navigation, openLog]);

  const [shownRows, setShownRows] = useState(HISTORY_PAGE);
  const [now] = useState(() => Date.now());
  const filteredEntries = useMemo(() => {
    return entries.filter((e) => {
      if (timeRange === 'all') return true;
      return e.recordedAt >= now - getRangeMs(timeRange);
    });
  }, [entries, timeRange, now]);

  const unitLabel = bodyMetricUnit(metric, unit);


  // Delete at once, Undo in the toast (no confirm dialog; nothing is lost silently).
  const removeEntry = async (e: HistoryRow) => {
    try {
      if (e.source === 'bodyweight') await deleteBodyweightEntry(e.id);
      else await deleteBodyMeasurement(e.id);
    } catch {
      toast({ title: 'Could not delete entry', variant: 'destructive' });
      return;
    }
    impact();
    toast({
      title: 'Entry deleted',
      variant: 'info',
      action: {
        label: 'Undo',
        onPress: () => {
          (e.source === 'bodyweight' ? restoreBodyweightEntry(e.id) : restoreBodyMeasurement(e.id))
            .catch(() => toast({ title: 'Could not undo', variant: 'destructive' }));
        },
      },
    });
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={[]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={SCREEN_CONTENT}>
        <View className="mt-2 flex-row flex-wrap gap-1.5">
          {visibleMetrics.map((m) => (
            <Chip
              key={m}
              size="sm"
              label={BODY_METRIC_LABELS[m]}
              selected={metric === m}
              onPress={() => setMetric(m)}
            />
          ))}
        </View>

        {error && !loaded ? (
          <ErrorState onRetry={() => void refetch()} />
        ) : loaded && loaded.metric === metric && entries.length === 0 ? (
          <EmptyState
            mood="idle"
            prop="ruler"
            icon={<Icon icon={BarChart3} size={28} color="muted-foreground" />}
            title={`No ${BODY_METRIC_LABELS[metric].toLowerCase()} yet`}
            description="Log it now and again every week or two. Two entries draw a trend."
            actionLabel={`Log ${BODY_METRIC_LABELS[metric].toLowerCase()}`}
            onAction={() => openLog()}
          />
        ) : (
          <>
            <View className="mt-4 items-end">
              <TimeRangeDropdown value={timeRange} onChange={setTimeRange} />
            </View>

            <MiniChart title={BODY_METRIC_LABELS[metric]} data={filteredEntries} unitLabel={unitLabel} />

            <Section title="History" action={
              <Tappable onPress={() => openLog()} pressedOpacity={0.55} hitSlop={8} accessibilityRole="button" accessibilityLabel="Log an entry">
                <Caption className="font-medium text-primary-text">Log</Caption>
              </Tappable>
            }>
              {filteredEntries.length === 0 ? (
                <View className="items-center gap-2 py-8">
                  <Caption>Nothing logged in this period.</Caption>
                  <Button variant="ghost" size="sm" onPress={() => setTimeRange('all')}>
                    Show all time
                  </Button>
                </View>
              ) : (
                <ListGroup>
                  {filteredEntries.slice(0, shownRows).map((e) => {
                    const day = new Date(e.recordedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
                    return (
                      <View
                        key={`${e.source}-${e.id}`}
                        className="min-h-12 flex-row items-center justify-between">
                        <Body className="text-sm text-muted-foreground">{day}</Body>
                        <View className="flex-row items-center">
                          <Num value={e.value.toFixed(1)} unit={e.unit} />
                          <IconButton
                            icon={Trash2}
                            size={18}
                            color="muted-foreground"
                            accessibilityLabel={`Delete ${day} entry`}
                            onPress={() => void removeEntry(e)}
                            className="-mr-3"
                          />
                        </View>
                      </View>
                    );
                  })}
                </ListGroup>
              )}
              {filteredEntries.length > shownRows ? (
                <Button variant="ghost" size="sm" onPress={() => setShownRows((n) => n + HISTORY_PAGE)}>
                  Show more
                </Button>
              ) : null}
            </Section>
          </>
        )}
      </ScrollView>


      <Dialog
        open={manageOpen}
        onOpenChange={setManageOpen}
        title="Visible metrics"
        footer={<Button onPress={() => setManageOpen(false)}>Done</Button>}>
        <View className="gap-1 py-2">
          <Caption className="mb-2">Turn metrics off to hide them from logging and charts. One stays on.</Caption>
          {BODY_METRICS.map((m) => {
            const enabled = enabledBodyMetrics.includes(m);
            const locked = enabled && visibleMetrics.length === 1;
            return (
              <View key={m} className="flex-row items-center justify-between py-2.5">
                <Body className="text-foreground">{BODY_METRIC_LABELS[m]}</Body>
                <Switch
                  value={enabled}
                  disabled={locked}
                  onValueChange={() => toggleBodyMetric(m)}
                  accessibilityLabel={`Toggle ${BODY_METRIC_LABELS[m]}`}
                />
              </View>
            );
          })}
        </View>
      </Dialog>

    </SafeAreaView>
  );
}
