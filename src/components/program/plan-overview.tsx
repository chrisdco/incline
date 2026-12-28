import { Pressable, View } from 'react-native';
import { Check, Play } from 'lucide-react-native';

import { Icon } from '@/components/common/icon';
import { Body, Caption, Text } from '@/components/common/text';
import { FlushGroup, Section } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { awayOffer } from '@/contracts/plans/plan-shift';

import { usePlanShiftActions } from './plan-shift-actions';
import { PHASE_COPY, type MuscleBandRow, type PlanOverview, type PlanWeekDay } from '@/contracts/plans/plan-overview';
import { MUSCLE_LABELS } from '@/lib/labels';
import { useSettings } from '@/store/settings-store';
import { cn } from '@/lib/cn';
import type { MuscleGroup } from '@/db/types';

const WEEKDAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const STATUS: Record<PlanWeekDay['status'], string> = {
  done: 'Done',
  missed: 'Missed',
  today: 'Today',
  upcoming: 'Coming up',
  skipped: 'Skipped',
  wont_fit: 'Won’t fit',
};
const short = (ms: number) => WEEKDAY[(new Date(ms).getDay() + 6) % 7];

export function dayLabel(date: number): string {
  return new Date(date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

/** "Build · week 2 of 6 · ends 20 Jan": the plan screen's subtitle when active. */
export function phaseLine(o: PlanOverview): string {
  if (!o.started) return `Starts ${dayLabel(o.startsOn)} · ${o.totalWeeks} week${o.totalWeeks === 1 ? '' : 's'}`;
  if (o.finished) return `Plan complete · ${o.totalWeeks} week${o.totalWeeks === 1 ? '' : 's'}`;
  const ends = new Date(o.endsOn).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  return `${PHASE_COPY[o.phase].label} · week ${o.week} of ${o.totalWeeks} · ends ${ends}`;
}

/**
 * Today first, then the rest of this plan week, then sets per muscle against
 * the target band (PLANS.md §3, §5). Today is a callout card; the week and
 * muscles are plain rows (SYSTEM.md "Content treatment"). Missed
 * days stay muted, never red.
 */
export function PlanOverviewView({
  overview,
  onStartToday,
  starting,
  onRestart,
  light,
}: {
  overview: PlanOverview;
  /** Present when today has a session that can start. */
  onStartToday?: () => void;
  starting?: boolean;
  /** Restart from the beginning (the away offer). */
  onRestart?: () => void;
  /** Sessions marked lighter (plan-adapt): half the working sets. */
  light?: readonly string[];
}) {
  const showStreaks = useSettings((s) => s.showStreaks);
  const o = overview;
  const lightSet = new Set(light ?? []);
  const a = o.adherence;
  const act = usePlanShiftActions();
  const away = awayOffer(o);
  return (
    <>
      {away ? (
        <Section title="Welcome back">
          <Card>
            <Body className="text-foreground">{away.text}</Body>
            <View className="mt-3 flex-row gap-2">
              <Button size="sm" variant="tonal" className="flex-1" onPress={() => o.progress.awaySince !== null && act.pickUp(o.progress.awaySince)}>
                {`Pick up at week ${o.week}`}
              </Button>
              {onRestart ? (
                <Button size="sm" variant="outline" className="flex-1" onPress={onRestart}>
                  Restart
                </Button>
              ) : null}
            </View>
          </Card>
        </Section>
      ) : null}

      <Section title="Today">
        <Card>
          <TodayRow overview={o} onStart={onStartToday} starting={starting} light={!!o.today.key && lightSet.has(o.today.key)} />
          {o.today.status === 'session' && o.today.key ? (
            <View className="mt-3 flex-row gap-2">
              <Button size="sm" variant="tonal" className="flex-1" onPress={() => act.notToday(o.today.key!, o.today.planned)}>
                Not today
              </Button>
              <Button size="sm" variant="outline" className="flex-1" onPress={() => act.skip(o.today.key!, o.today.planned)}>
                Skip this week
              </Button>
            </View>
          ) : null}
        </Card>
        <Caption className="mt-2">{o.started ? PHASE_COPY[o.phase].hint : 'Until the start day, Home suggests from your recent training.'}</Caption>
      </Section>

      {o.thisWeek.length ? (
        <Section
          title="This week"
          action={
            <Caption className="tabular-nums">
              {a.weekDone} of {a.weekScheduled} done
            </Caption>
          }>
          <FlushGroup>
            {o.thisWeek.map((d) => (
              <WeekDayRow
                key={d.key}
                day={d}
                onRestore={d.status === 'skipped' ? () => act.restore(d.key, d.planned) : undefined}
                onNormal={lightSet.has(d.key) && d.status !== 'done' ? () => act.light([d.key], false, `${d.planned ?? 'Session'} back to normal`) : undefined}
              />
            ))}
          </FlushGroup>
          {o.wontFit.length ? (
            <Caption className="mt-2">
              {`${o.wontFit.join(' and ')} won’t fit before the week ends, so the week moves on. Skip another session to make room.`}
            </Caption>
          ) : null}
          <Caption className="mt-2 tabular-nums">
            {a.due === 0 ? `${a.scheduled} sessions in this plan` : `Whole plan: ${a.done} of ${a.due} due sessions done`}
            {showStreaks && o.progress.streak > 1 ? ` · ${o.progress.streak} in a row` : ''}
            {o.progress.extra > 0 ? ` · +${o.progress.extra} extra` : ''}
            {o.progress.pauses.length ? ` · paused ${o.progress.pauses.length} wk` : ''}
          </Caption>
          <View className="mt-3 flex-row items-center gap-3 px-1">
            <View className="flex-1">
              <Body className="text-foreground">Keep dates fixed</Body>
              <Caption className="mt-0.5">
                {o.progress.keepDates
                  ? 'A missed week stays missed; the plan ends on its date.'
                  : 'Off: a week with nothing done pauses the plan and moves the end.'}
              </Caption>
            </View>
            <Switch value={o.progress.keepDates} onValueChange={act.keepDates} accessibilityLabel="Keep dates fixed" />
          </View>
        </Section>
      ) : null}

      {o.muscles ? (
        <Section
          title="Sets per muscle this week"
          action={
            <Caption className="tabular-nums">
              target {o.muscles[0]?.band[0]}–{o.muscles[0]?.band[1]}
            </Caption>
          }>
          <FlushGroup>
            {o.muscles.map((m) => (
              <MuscleRow key={m.muscle} row={m} deload={o.deloadWeek} />
            ))}
          </FlushGroup>
          <Caption className="mt-2">
            {o.deloadWeek
              ? 'Deload week: lighter on purpose, so the band doesn’t apply.'
              : 'Working sets logged this plan week; a secondary muscle counts half. The tick is what this week’s routines plan.'}
          </Caption>
        </Section>
      ) : null}
    </>
  );
}

function TodayRow({ overview: o, onStart, starting, light }: { overview: PlanOverview; onStart?: () => void; starting?: boolean; light?: boolean }) {
  if (!o.started) {
    return (
      <View className="py-1">
        <Body className="font-medium text-foreground">Starts {dayLabel(o.startsOn)}</Body>
        <Caption className="mt-0.5">{nextLine(o)}</Caption>
      </View>
    );
  }
  if (o.finished) {
    return (
      <View className="py-1">
        <Body className="font-medium text-foreground">Plan complete</Body>
        <Caption className="mt-0.5">
          {o.adherence.done} of {o.adherence.scheduled} sessions done. Run it again or pick your next plan.
        </Caption>
      </View>
    );
  }
  if (o.today.status === 'done') {
    return (
      <View className="flex-row items-center gap-3 py-1">
        <View className="h-9 w-9 items-center justify-center rounded-full bg-primary">
          <Icon icon={Check} size={16} color="primary-foreground" />
        </View>
        <View className="flex-1">
          <Body className="font-medium text-foreground">Done: {o.today.did}</Body>
          <Caption className="mt-0.5">{nextLine(o)}</Caption>
        </View>
      </View>
    );
  }
  if (o.today.status === 'rest') {
    return (
      <View className="py-1">
        <Body className="font-medium text-foreground">Rest day</Body>
        <Caption className="mt-0.5">{nextLine(o)}</Caption>
      </View>
    );
  }
  return (
    <View className="flex-row items-center gap-3 py-1">
      <View className="flex-1">
        <Body className="font-medium text-foreground">{o.today.planned}</Body>
        <Caption className="mt-0.5">{todayNote(o, !!light)}</Caption>
      </View>
      {onStart ? (
        <Pressable
          onPress={onStart}
          disabled={starting}
          accessibilityRole="button"
          accessibilityLabel={`Start ${o.today.planned ?? 'workout'}`}
          className="h-11 flex-row items-center gap-2 rounded-xl bg-primary px-4 active:opacity-80">
          <Icon icon={Play} size={14} color="primary-foreground" />
          <Text className="text-sm font-semibold text-primary-foreground">Start</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function todayNote(o: PlanOverview, light: boolean): string {
  const where = o.today.movedFrom !== null ? `Moved from ${short(o.today.movedFrom)}` : 'Scheduled for today';
  return light ? `${where} · lighter: half the sets` : where;
}

function nextLine(o: PlanOverview): string {
  if (!o.next) return 'Nothing else scheduled in this plan.';
  return `Next: ${o.next.planned ?? 'Workout'} · ${dayLabel(o.next.date)}${o.next.movedFrom !== null ? ` (moved from ${short(o.next.movedFrom)})` : ''}`;
}

function weekDayNote(d: PlanWeekDay, light: boolean): string | null {
  if (d.status === 'done' && d.did && d.planned && d.did !== d.planned) return `Did ${d.did}`;
  const moved = d.movedFrom !== null ? `Moved from ${short(d.movedFrom)}` : null;
  if (light) return moved ? `${moved} · lighter` : 'Lighter: half the sets';
  return moved;
}

function WeekDayRow({ day: d, onRestore, onNormal }: { day: PlanWeekDay; onRestore?: () => void; onNormal?: () => void }) {
  const muted = d.status === 'missed' || d.status === 'skipped' || d.status === 'wont_fit';
  const note = weekDayNote(d, !!onNormal);
  return (
    <View className="flex-row items-center gap-3 py-3" accessible={!onRestore && !onNormal} accessibilityLabel={`${dayLabel(d.date)}: ${d.planned ?? 'Workout'}, ${STATUS[d.status]}${note ? `, ${note}` : ''}`}>
      <Text className={cn('w-10 text-sm tabular-nums', d.status === 'today' ? 'font-semibold text-primary-text' : 'text-muted-foreground')}>
        {d.status === 'skipped' || d.status === 'wont_fit' ? '–' : WEEKDAY[d.day - 1]}
      </Text>
      <View className="min-w-0 flex-1">
        <Body className={cn('text-foreground', muted && 'text-muted-foreground')} numberOfLines={1}>
          {d.planned ?? 'Workout'}
        </Body>
        {note ? <Caption className="mt-0.5" numberOfLines={1}>{note}</Caption> : null}
      </View>
      {d.status === 'done' ? (
        <View className="flex-row items-center gap-1">
          <Icon icon={Check} size={14} color="primary" />
          <Caption className="text-primary-text">Done</Caption>
        </View>
      ) : onRestore ? (
        <Pressable onPress={onRestore} accessibilityRole="button" accessibilityLabel={`Put ${d.planned ?? 'session'} back`} hitSlop={8} className="active:opacity-60">
          <Caption className="font-medium text-primary-text">Put back</Caption>
        </Pressable>
      ) : onNormal ? (
        <Pressable onPress={onNormal} accessibilityRole="button" accessibilityLabel={`${d.planned ?? 'Session'} back to normal sets`} hitSlop={8} className="active:opacity-60">
          <Caption className="font-medium text-primary-text">Normal</Caption>
        </Pressable>
      ) : (
        <Caption className={cn(d.status === 'today' && 'font-medium text-foreground')}>{STATUS[d.status]}</Caption>
      )}
    </View>
  );
}

function MuscleRow({ row: m, deload }: { row: MuscleBandRow; deload: boolean }) {
  const [lo, hi] = m.band;
  const scale = Math.max(hi * 1.25, m.done, m.planned ?? 0, 1);
  const pct = (n: number) => `${Math.min(100, (n / scale) * 100)}%` as const;
  const label = MUSCLE_LABELS[m.muscle as MuscleGroup] ?? m.muscle;
  const status = deload ? null : m.status === 'below' ? 'below' : m.status === 'above' ? 'above' : null;
  return (
    <View className="gap-2 py-3" accessible accessibilityLabel={`${label}: ${m.done} sets done${m.planned != null ? ` of ${m.planned} planned` : ''}, target ${lo} to ${hi}`}>
      <View className="flex-row items-baseline justify-between">
        <Body className="text-foreground">{label}</Body>
        <Text className="text-sm tabular-nums text-foreground">
          {m.done}
          {m.planned != null ? <Text className="text-sm text-muted-foreground">{` / ${m.planned}`}</Text> : null}
          {status ? <Text className="text-xs text-muted-foreground">{m.planned != null ? (status === 'below' ? '  plan below range' : '  plan above range') : status === 'below' ? '  below range' : '  above range'}</Text> : null}
        </Text>
      </View>
      <View className="h-1.5 overflow-hidden rounded-full bg-muted">
        {/* Target band, then what's done, then the planned tick. */}
        <View className="absolute h-full bg-primary/20" style={{ left: pct(lo), width: `${((hi - lo) / scale) * 100}%` }} />
        <View className="h-full rounded-full bg-primary" style={{ width: pct(m.done) }} />
        {m.planned != null && m.planned > 0 ? (
          <View className="absolute h-full w-0.5 bg-foreground/60" style={{ left: pct(m.planned) }} />
        ) : null}
      </View>
    </View>
  );
}
