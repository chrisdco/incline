/**
 * Exercise detail → Progress. One range for the whole tab, then sections the
 * person can reorder or hide (Customize). Defaults stay calm: overview, the
 * three trend charts, best weight by reps and records; sessions-per-week and
 * rep ranges are one switch away. Numbers come from
 * contracts/progress/exercise-progress so web and Ask agree.
 *
 * Treatment (SYSTEM.md "Content treatment"): stats and charts sit in cards;
 * tables and bars sit plain on the page with a heading, like Hevy's Set Records.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { Caption, Text } from '@/components/common/text';
import { EmptyState } from '@/components/common/states';
import { SegmentedControl } from '@/components/common/segmented-control';
import { StatRow } from '@/components/layout';
import { Card } from '@/components/ui/card';
import { CustomizeButton, SectionCustomizer, useSectionLayout } from '@/components/layout/section-customizer';
import { Mascot } from '@/components/common/mascot';
import { SeriesAreaChart } from '@/components/progress/series-area-chart';
import { VolumeChart, type VolumeBar } from '@/components/progress/volume-chart';
import { SECTION_SCREENS } from '@/contracts/layout/sections';
import { liftFace } from '@/contracts/visual/mascot';
import {
  DEFAULT_PROGRESS_RANGE,
  EXERCISE_PROGRESS_SECTIONS,
  PREVIOUS_SPAN,
  PROGRESS_RANGES,
  daysInRange,
  liftDays,
  liftFrequency,
  progressOverview,
  rangeStart,
  recordTimeline,
  repBests,
  repMix,
  type LiftDay,
  type LiftSet,
  type ProgressRange,
} from '@/contracts/progress/exercise-progress';
import { formatDisplayVolume, formatDisplayWeight } from '@/db/calc';
import type { Unit } from '@/db/types';
import { useExerciseLiftSets } from '@/hooks/use-data';
import { localDayKey } from '@/lib/consistency';
import { kgToDisplay } from '@/lib/units';
import { useSettings } from '@/store/settings-store';

const RANGE_VALUES = [...PROGRESS_RANGES];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const TABLE_HEAD = 'text-xs text-muted-foreground';
const NO_SETS: LiftSet[] = [];

/** '2026-11-03' → '3 Nov'. */
export function chartDateLabel(iso: string): string {
  const parts = iso.split('-');
  if (parts.length < 3) return iso;
  return `${Number(parts[2])} ${MONTHS[Number(parts[1]) - 1] ?? parts[1]}`;
}

function monthLabel(iso: string): string {
  return MONTHS[Number(iso.slice(5, 7)) - 1] ?? iso.slice(5, 7);
}

export function ExerciseProgress({ exerciseId, unit, hasFix = false }: { exerciseId: number; unit: Unit; /** A stalled-lift fix is waiting on the Summary tab. */ hasFix?: boolean }) {
  const { data, loading } = useExerciseLiftSets(exerciseId);
  const sets = data ?? NO_SETS;
  const weekStartsOn = useSettings((s) => s.weekStartsOn);
  const [range, setRange] = useState<ProgressRange>(DEFAULT_PROGRESS_RANGE);
  const [customizing, setCustomizing] = useState(false);
  const layout = useSectionLayout(SECTION_SCREENS.exerciseProgress, EXERCISE_PROGRESS_SECTIONS);
  // Stable for the tab's life: a range is "the last 3 months from today".
  const [today] = useState(() => localDayKey(Date.now()));

  const days = useMemo(() => liftDays(sets), [sets]);
  const shownDays = useMemo(() => daysInRange(days, rangeStart(range, today)), [days, range, today]);

  if (loading && !data) return null;
  if (days.length < 2) {
    return (
      <EmptyState
        title="Not enough data yet"
        description="Log this exercise in two sessions to see its trend, records and best weights."
      />
    );
  }

  const fmtW = (kg: number) => formatDisplayWeight(kgToDisplay(kg, unit), unit);
  const render = (id: string): ReactNode => {
    switch (id) {
      case 'overview':
        return <OverviewSection days={days} range={range} today={today} fmtW={fmtW} hasFix={hasFix} />;
      case 'e1rm':
        return <TrendSection title="Estimated 1RM" days={shownDays} pick={(d) => kgToDisplay(d.bestE1rm, unit)} format={(v) => formatDisplayWeight(v, unit)} />;
      case 'volume':
        return <TrendSection title="Best set volume" note="Weight × reps of the day's biggest set" days={shownDays} pick={(d) => kgToDisplay(d.bestSetVolume, unit)} format={(v) => formatDisplayVolume(v, unit)} />;
      case 'heaviest':
        return <TrendSection title="Heaviest weight" days={shownDays} pick={(d) => kgToDisplay(d.heaviestKg, unit)} format={(v) => formatDisplayWeight(v, unit)} />;
      case 'repBests':
        return <RepBestsSection sets={sets} range={range} today={today} fmtW={fmtW} />;
      case 'records':
        return <RecordsSection days={days} range={range} today={today} fmtW={fmtW} />;
      case 'frequency':
        return <FrequencySection days={days} range={range} today={today} unit={unit} weekStartsOn={weekStartsOn} />;
      case 'mix':
        return <MixSection sets={sets} range={range} today={today} />;
      default:
        return null;
    }
  };

  return (
    <View className="gap-4">
      <View className="flex-row items-center gap-2">
        <SegmentedControl className="flex-1" values={RANGE_VALUES} value={range} onChange={setRange} />
        <CustomizeButton onPress={() => setCustomizing(true)} />
      </View>
      {layout.visible.map((s) => (
        <View key={s.id}>{render(s.id)}</View>
      ))}
      <SectionCustomizer
        open={customizing}
        onOpenChange={setCustomizing}
        title="Customize Progress"
        sections={layout.sections}
        onChange={layout.save}
        isCustom={layout.isCustom}
      />
    </View>
  );
}

function SectionHead({ title, note, right }: { title: string; note?: string; right?: ReactNode }) {
  return (
    <View className="mb-3 flex-row items-start justify-between gap-3">
      <View className="flex-1">
        <Text className="text-base font-semibold text-foreground">{title}</Text>
        {note ? <Caption className="mt-0.5">{note}</Caption> : null}
      </View>
      {right}
    </View>
  );
}

function OverviewSection({
  days, range, today, fmtW, hasFix,
}: { days: LiftDay[]; range: ProgressRange; today: string; fmtW: (kg: number) => string; hasFix: boolean }) {
  const o = progressOverview(days, range, today);
  const loaded = o.bestE1rm > 0;
  const change =
    o.changeKg == null
      ? null
      : o.changeKg === 0
        ? `Level ${PREVIOUS_SPAN[range]}`
        : `${o.changeKg > 0 ? 'Up' : 'Down'} ${fmtW(Math.abs(o.changeKg))} (${o.changePct! > 0 ? '+' : ''}${o.changePct}%) ${PREVIOUS_SPAN[range]}`;
  const latest = days[days.length - 1];
  const face = liftFace({
    hasFix,
    latestIsRecord: recordTimeline(days, 'all', today).some((r) => r.date === latest?.date),
    changeKg: o.changeKg,
  });
  const line = o.sessions === 0 ? 'No sessions in this range. Try a longer one.' : change;
  return (
    <View className="gap-3 pt-1">
      {/* The answer first, then the numbers behind it. Tilt looks down at them. */}
      {line ? (
        <View className="flex-row items-center gap-2">
          <Mascot mood={face.mood} act={face.act} gaze={face.act ? undefined : 'down'} size={20} />
          <Text className="flex-1 text-base font-medium text-foreground">{line}</Text>
        </View>
      ) : null}
      <StatRow
        stats={[
          loaded ? { label: 'Best e1RM', value: fmtW(o.bestE1rm) } : { label: 'Most reps', value: o.mostReps || '0' },
          { label: 'Sessions', value: o.sessions, sub: o.sessions ? `${o.perWeek} a week` : undefined },
          { label: 'Sets', value: o.sets },
        ]}
      />
    </View>
  );
}

function TrendSection({
  title, note, days, pick, format,
}: {
  title: string;
  note?: string;
  days: LiftDay[];
  pick: (d: LiftDay) => number;
  format: (v: number) => string;
}) {
  const points = days.map((d) => ({ label: chartDateLabel(d.date), value: pick(d) }));
  const latest = points[points.length - 1];
  return (
    <Card>
      <SectionHead
        title={title}
        note={note}
        right={latest ? <Text className="text-base font-semibold tabular-nums text-foreground">{format(latest.value)}</Text> : null}
      />
      <SeriesAreaChart points={points} formatValue={format} emptyLabel="Two sessions in this range draw a trend." />
    </Card>
  );
}

function RepBestsSection({
  sets, range, today, fmtW,
}: { sets: LiftSet[]; range: ProgressRange; today: string; fmtW: (kg: number) => string }) {
  const rows = repBests(sets, range, today);
  return (
    <View className="pt-2">
      <SectionHead title="Best weight by reps" note="Heaviest set with at least this many reps" />
      {rows.length === 0 ? (
        <Caption>No weighted sets in this range.</Caption>
      ) : (
        <View>
          <View className="flex-row pb-2">
            <Text className={`w-16 ${TABLE_HEAD}`}>Reps</Text>
            <Text className={`flex-1 text-right ${TABLE_HEAD}`}>Weight</Text>
            <Text className={`flex-1 text-right ${TABLE_HEAD}`}>When</Text>
          </View>
          {rows.map((r) => (
            <View key={r.reps} className="min-h-11 flex-row items-center border-t border-divider">
              <Text className="w-16 text-base tabular-nums text-foreground">{r.reps}+</Text>
              <View className="flex-1 items-end">
                <Text className="text-base font-semibold tabular-nums text-foreground">{fmtW(r.weightKg)}</Text>
                {r.gainKg ? <Caption className="text-primary-text">+{fmtW(r.gainKg)}</Caption> : null}
              </View>
              <Caption className="flex-1 text-right">{chartDateLabel(r.date)}</Caption>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function RecordsSection({
  days, range, today, fmtW,
}: { days: LiftDay[]; range: ProgressRange; today: string; fmtW: (kg: number) => string }) {
  const rows = recordTimeline(days, range, today);
  return (
    <View className="pt-2">
      <SectionHead title="Records" note="Sessions that beat your best estimated 1RM" />
      {rows.length === 0 ? (
        <Caption>No new records in this range.</Caption>
      ) : (
        rows.map((r, i) => (
          <View key={r.date} className={i > 0 ? 'min-h-11 flex-row items-center border-t border-divider' : 'min-h-11 flex-row items-center'}>
            <Caption className="w-16">{chartDateLabel(r.date)}</Caption>
            <Text className="flex-1 text-base tabular-nums text-foreground">
              {fmtW(r.weightKg)} × {r.reps}
            </Text>
            <View className="items-end">
              <Text className="text-base font-semibold tabular-nums text-foreground">{fmtW(r.e1rm)}</Text>
              <Caption className="text-primary-text">+{fmtW(r.gainKg)}</Caption>
            </View>
          </View>
        ))
      )}
    </View>
  );
}

function FrequencySection({
  days, range, today, unit, weekStartsOn,
}: {
  days: LiftDay[];
  range: ProgressRange;
  today: string;
  unit: Unit;
  weekStartsOn: 'monday' | 'sunday';
}) {
  const { by, buckets } = liftFrequency(days, range, today, weekStartsOn);
  const bars: VolumeBar[] = buckets.map((b) => ({
    label: by === 'week' ? chartDateLabel(b.start) : monthLabel(b.start),
    detail: by === 'week' ? `Week of ${chartDateLabel(b.start)}` : `${monthLabel(b.start)} ${b.start.slice(0, 4)}`,
    value: b.sets,
    sessions: b.sessions,
  }));
  return (
    <Card>
      <SectionHead title={by === 'week' ? 'Sets per week' : 'Sets per month'} note="Working sets of this lift, sessions on the right; dashed line is the average" />
      <VolumeChart data={bars} unit={unit} formatValue={(v) => `${v} set${v === 1 ? '' : 's'}`} chartLabel="Sets of this exercise over time" />
    </Card>
  );
}

function MixSection({ sets, range, today }: { sets: LiftSet[]; range: ProgressRange; today: string }) {
  const slices = repMix(sets, range, today);
  const total = slices.reduce((n, s) => n + s.sets, 0);
  return (
    <View className="pt-2">
      <SectionHead title="Rep ranges" note="Low reps build strength; 6–12 is the usual size range" />
      {total === 0 ? (
        <Caption>No sets in this range.</Caption>
      ) : (
        <View className="gap-3">
          {slices.map((s) => (
            <View key={s.id} className="gap-1">
              <View className="flex-row justify-between">
                <Text className="text-sm text-foreground">{s.label}</Text>
                <Caption className="tabular-nums">
                  {s.pct}% · {s.sets} set{s.sets === 1 ? '' : 's'}
                </Caption>
              </View>
              <View className="h-2 overflow-hidden rounded-full bg-muted">
                <View className="h-full rounded-full bg-primary" style={{ width: `${s.pct}%` }} />
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}
