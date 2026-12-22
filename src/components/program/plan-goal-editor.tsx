import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Plus, X } from 'lucide-react-native';

import { Chip } from '@/components/common/chip';
import { Icon } from '@/components/common/icon';
import { Body, Caption } from '@/components/common/text';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { ExercisePickerSheet } from '@/components/workout/exercise-picker-sheet';
import {
  BODY_GOAL_COPY,
  BODY_GOALS,
  MAX_KEY_LIFTS,
  PLAN_GOAL_COPY,
  PLAN_GOALS,
  type BodyGoal,
  type KeyLift,
  type PlanGoal,
} from '@/contracts/plans/plan-goal';
import { bandLine } from '@/contracts/plans/arcs';
import { exerciseRefForId, exerciseRefKey } from '@/sync/exercise-ref';
import { displayToKg, kgToDisplay, weightLabel } from '@/lib/units';
import type { Unit } from '@/db/types';

export interface PlanGoalValue {
  goal: PlanGoal | null;
  bodyGoal: BodyGoal | null;
  keyLifts: KeyLift[];
  stepsGoal: number | null;
}

const STEP_OPTIONS = [6000, 8000, 10000, 12000];

/**
 * Goal, body goal and up to three key lifts with optional targets
 * (PLANS.md §2, §12). Everything is optional: a plan without a goal works
 * like before. Targets are typed in the person's unit, stored in kg.
 */
export function PlanGoalEditor({
  value,
  onChange,
  unit,
}: {
  value: PlanGoalValue;
  onChange: (next: PlanGoalValue) => void;
  unit: Unit;
}) {
  const [picking, setPicking] = useState(false);
  const set = (patch: Partial<PlanGoalValue>) => onChange({ ...value, ...patch });
  const setLift = (i: number, lift: KeyLift | null) => {
    const next = value.keyLifts.slice();
    if (lift) next[i] = lift;
    else next.splice(i, 1);
    set({ keyLifts: next });
  };

  return (
    <View className="gap-4">
      <View>
        <Label>Goal</Label>
        <View className="mt-2 flex-row flex-wrap gap-2">
          {PLAN_GOALS.map((g) => (
            <Chip key={g} label={PLAN_GOAL_COPY[g].label} selected={value.goal === g} onPress={() => set({ goal: value.goal === g ? null : g })} />
          ))}
        </View>
      </View>
      <View>
        <Label>Bodyweight</Label>
        <View className="mt-2 flex-row flex-wrap gap-2">
          {BODY_GOALS.map((g) => (
            <Chip key={g} label={BODY_GOAL_COPY[g]} selected={value.bodyGoal === g} onPress={() => set({ bodyGoal: value.bodyGoal === g ? null : g })} />
          ))}
        </View>
        <Caption className="mt-1.5">
          {value.bodyGoal
            ? `The plan shows your weigh-in trend against ${bandLine(value.bodyGoal)}.`
            : 'Optional. Adds your bodyweight trend to the plan when you log it.'}
        </Caption>
      </View>
      <View>
        <Label>Daily walk</Label>
        <View className="mt-2 flex-row flex-wrap gap-2">
          <Chip label="Off" selected={value.stepsGoal == null} onPress={() => set({ stepsGoal: null })} />
          {STEP_OPTIONS.map((n) => (
            <Chip key={n} label={`${n / 1000}k steps`} selected={value.stepsGoal === n} onPress={() => set({ stepsGoal: n })} />
          ))}
        </View>
        <Caption className="mt-1.5">Optional habit. Steps come from Health Connect when it&apos;s connected.</Caption>
      </View>
      <View>
        <Label>{`Key lifts, up to ${MAX_KEY_LIFTS}`}</Label>
        <Caption className="mt-1">The plan shows whether each is on track for its target by the last week.</Caption>
        <View className="mt-2 gap-2">
          {value.keyLifts.map((lift, i) => (
            <KeyLiftRow key={lift.key} lift={lift} unit={unit} onChange={(l) => setLift(i, l)} />
          ))}
          {value.keyLifts.length < MAX_KEY_LIFTS ? (
            <Pressable
              onPress={() => setPicking(true)}
              accessibilityRole="button"
              accessibilityLabel="Add key lift"
              className="min-h-11 flex-row items-center gap-2 py-2"
              hitSlop={6}>
              <Icon icon={Plus} size={16} color="primary" />
              <Body className="font-medium text-primary-text">Add key lift</Body>
            </Pressable>
          ) : null}
        </View>
      </View>
      <ExercisePickerSheet
        open={picking}
        onOpenChange={setPicking}
        title="Key lift"
        onPick={(ex) => {
          setPicking(false);
          void exerciseRefForId(ex.id).then((ref) => {
            const key = exerciseRefKey(ref);
            if (!key || value.keyLifts.some((l) => l.key === key)) return;
            set({ keyLifts: [...value.keyLifts, { key, name: ex.name }] });
          });
        }}
      />
    </View>
  );
}

function KeyLiftRow({ lift, unit, onChange }: { lift: KeyLift; unit: Unit; onChange: (l: KeyLift | null) => void }) {
  const [kg, setKg] = useState(lift.target ? String(Math.round(kgToDisplay(lift.target.kg, unit) * 10) / 10) : '');
  const [reps, setReps] = useState(lift.target ? String(lift.target.reps) : '1');
  const commit = (nextKg: string, nextReps: string) => {
    const w = Number(nextKg.replace(',', '.'));
    const r = Math.round(Number(nextReps));
    if (!(w > 0) || !(r >= 1 && r <= 30)) {
      onChange({ key: lift.key, name: lift.name });
      return;
    }
    onChange({ key: lift.key, name: lift.name, target: { kg: Math.round(displayToKg(w, unit) * 100) / 100, reps: r } });
  };
  return (
    <View className="gap-2 py-2">
      <View className="flex-row items-center gap-2">
        <Body className="flex-1 font-medium text-foreground" numberOfLines={1}>{lift.name}</Body>
        <Pressable onPress={() => onChange(null)} accessibilityRole="button" accessibilityLabel={`Remove ${lift.name}`} hitSlop={10} className="h-9 w-9 items-center justify-center">
          <Icon icon={X} size={16} color="muted-foreground" />
        </Pressable>
      </View>
      <View className="flex-row items-center gap-2">
        <Caption className="w-14">Target</Caption>
        <Input
          value={kg}
          onChangeText={(t) => { setKg(t); commit(t, reps); }}
          keyboardType="decimal-pad"
          placeholder={weightLabel(unit)}
          accessibilityLabel={`${lift.name} target weight`}
          className="flex-1"
        />
        <Caption>×</Caption>
        <Input
          value={reps}
          onChangeText={(t) => { setReps(t); commit(kg, t); }}
          keyboardType="number-pad"
          placeholder="reps"
          accessibilityLabel={`${lift.name} target reps`}
          className="w-20"
        />
      </View>
    </View>
  );
}
