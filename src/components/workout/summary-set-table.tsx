import { Fragment } from 'react';
import { View } from 'react-native';
import { ArrowUpRight } from 'lucide-react-native';

import { Icon } from '@/components/common/icon';
import { Text } from '@/components/common/text';
import { splitUnit } from '@/components/layout';
import { displayE1rm } from '@/contracts/coaching/best-set';
import { formatWeight } from '@/db/calc';
import type { SessionSet } from '@/db/queries';
import type { Unit } from '@/db/types';
import { cn } from '@/lib/cn';
import { SET_TYPE_BADGE, SET_TYPE_LABEL } from '@/lib/set-marker';
import { weightLabel } from '@/lib/units';

const HEAD = 'text-2xs font-semibold uppercase tracking-wide text-muted-foreground';

/**
 * The sets of one exercise in a finished workout, as real columns.
 *
 *   SET        KG    REPS   RPE   E1RM
 *   1       102.5      5           119.6
 *   2       102.5      5           119.6 ↗
 *
 * Reference (Strong history detail, Hevy workout detail, 2026-12): the set
 * number sits left, every number is right-aligned in tabular digits so
 * columns line up down the card, units live once in the header (never per
 * cell). Strong's right column is the e1RM; ours too, blank above 12 reps
 * (an Epley estimate means little there, src/contracts/coaching/best-set.ts).
 * The set that made a record carries the incline mark ↗ in the accent and
 * its e1RM in the accent tone (SYSTEM.md §4): no box, no badge. Set letters
 * match the live session (W · D · F, src/lib/set-marker.ts). Rows are the
 * compact 44 pt height with hairlines between them (SYSTEM.md §2).
 *
 * kg, Reps and e1RM share the width equally (flex-1 each), so the numbers
 * spread across the card instead of bunching right, and every loaded
 * exercise has the same columns so they align card to card. A bodyweight
 * exercise shows Set and Reps only; RPE only when one was logged.
 */
export function SummarySetTable({
  sets,
  numbers,
  unit,
  showRpe,
  prSetId,
}: {
  /** A logged workout's sets, or an exercise's past-session rows (History). */
  sets: Pick<SessionSet, 'id' | 'weight' | 'reps' | 'rpe' | 'setType'>[];
  /** Shown set numbers (setNumbers()), same order as `sets`. */
  numbers: number[];
  /** Display unit for this exercise (per-exercise override resolved). */
  unit: Unit;
  showRpe: boolean;
  /** Set id that made this workout's record on the exercise, if any. */
  prSetId: number | null;
}) {
  const loaded = sets.some((s) => s.weight > 0);
  const rpe = showRpe && sets.some((s) => s.rpe != null);
  // Loaded work always gets the same columns (blank cells, not missing
  // ones), so kg / reps / e1RM line up from card to card down the page.
  const e1rmShown = loaded;
  const prCol = loaded;

  return (
    <View>
      <View className="flex-row items-center gap-2 pb-1">
        <Text className={cn(HEAD, 'w-10')}>Set</Text>
        {loaded ? <Text className={cn(HEAD, 'flex-1 text-right')}>{weightLabel(unit)}</Text> : null}
        <Text className={cn(HEAD, 'flex-1 text-right')}>Reps</Text>
        {rpe ? <Text className={cn(HEAD, 'w-10 text-right')}>RPE</Text> : null}
        {e1rmShown ? <Text className={cn(HEAD, 'flex-1 text-right')}>e1RM</Text> : null}
        {prCol ? <View className="w-4" /> : null}
      </View>
      {sets.map((s, i) => {
        const type = s.setType ?? 'working';
        const isPr = s.id === prSetId;
        const e1rm = displayE1rm(s.weight, s.reps);
        return (
          <Fragment key={s.id}>
            {i > 0 ? <View className="h-px bg-hairline" /> : null}
            <View
              className="min-h-11 flex-row items-center gap-2"
              accessibilityLabel={[
                type === 'working' ? `Set ${numbers[i]}` : SET_TYPE_LABEL[type],
                s.weight > 0 ? `${formatWeight(s.weight, unit)} for ${s.reps} reps` : `${s.reps} reps`,
                isPr ? 'personal record' : null,
              ].filter(Boolean).join(', ')}>
              <View className="w-10 flex-row items-baseline gap-0.5">
                <Text className={cn('text-base font-semibold tabular-nums', type === 'drop' ? SET_TYPE_BADGE.drop.className : 'text-muted-foreground')}>
                  {type === 'drop' ? 'D' : numbers[i]}
                </Text>
                {type === 'warmup' || type === 'failure' ? (
                  <Text className={cn('text-xs font-bold', SET_TYPE_BADGE[type].className)}>{SET_TYPE_BADGE[type].letter}</Text>
                ) : null}
              </View>
              {loaded ? (
                <Text className="flex-1 text-right text-base font-medium tabular-nums text-foreground">
                  {s.weight > 0 ? splitUnit(formatWeight(s.weight, unit))[0] : '—'}
                </Text>
              ) : null}
              <Text className="flex-1 text-right text-base font-medium tabular-nums text-foreground">
                {s.reps}
              </Text>
              {rpe ? (
                <Text className="w-10 text-right text-sm tabular-nums text-muted-foreground">{s.rpe ?? ''}</Text>
              ) : null}
              {e1rmShown ? (
                <Text className={cn('flex-1 text-right text-sm tabular-nums', isPr ? 'font-semibold text-primary-text' : 'text-muted-foreground')}>
                  {e1rm != null ? splitUnit(formatWeight(e1rm, unit))[0] : ''}
                </Text>
              ) : null}
              {prCol ? (
                <View className="w-4 items-end">{isPr ? <Icon icon={ArrowUpRight} size={14} color="primary" /> : null}</View>
              ) : null}
            </View>
          </Fragment>
        );
      })}
    </View>
  );
}
