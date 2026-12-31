import { useState } from 'react';
import { Alert } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Check, Clock, FlaskConical, Utensils } from 'lucide-react-native';

import { Icon } from '@/components/common/icon';
import { Caption } from '@/components/common/text';
import { ListGroup, ListRow, Section } from '@/components/layout';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/toast';
import { MEAL_TYPE_LABEL, mealName, mealTotals } from '@/contracts/nutrition/meals';
import { forgetMealsInHealth, setMealDeleted, type PhoneMeal } from '@/db/queries/meals';
import { getHealthPort } from '@/health';
import { advanceTestMeal, NO_TEST_MEAL, readTestMeal, saveTestMeal, TEST_MEAL_COPY } from '@/health/test-meal';
import { queryClient } from '@/lib/query-client';
import { recentMealsQuery } from '@/lib/query-keys';
import { useSettings } from '@/store/settings-store';

const TEST_MEAL_KEY = ['health', 'testMeal'] as const;

function mealLine(m: PhoneMeal): string {
  const t = mealTotals(m.items);
  const when = new Date(m.eatenAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  return `${MEAL_TYPE_LABEL[m.mealType]}, ${when} · ${t.kcal.toLocaleString()} kcal, ${Math.round(t.protein_g)} g protein`;
}

function healthLine(m: PhoneMeal, saving: boolean): string {
  if (m.inHealth) return 'In Health Connect';
  return saving ? 'Waiting for Health Connect' : 'Only in Incline';
}

/** Write access, asked for the first time it is needed. */
async function mayWriteFoods(): Promise<boolean> {
  const port = getHealthPort();
  return (await port.canWriteFoods()) || (await port.requestWriteFoods());
}

const NOT_ALLOWED = {
  title: 'Not allowed',
  description: 'Allow Incline to write nutrition in Health Connect. If it isn’t listed there, install the newest Incline build',
  variant: 'warning',
} as const;

/**
 * Meals logged from Claude, on the Health screen: the switch that copies them
 * to Health Connect, the last few with where each one is, and a test meal for
 * checking what another health app makes of them.
 */
export function HealthMeals() {
  const { toast } = useToast();
  const saving = useSettings((s) => s.healthWriteMeals);
  const setSaving = useSettings((s) => s.setHealthWriteMeals);
  const { data: meals = [] } = useQuery(recentMealsQuery);
  const { data: test = NO_TEST_MEAL } = useQuery({ queryKey: TEST_MEAL_KEY, queryFn: readTestMeal, staleTime: Infinity });
  const [busy, setBusy] = useState(false);

  const toggle = async (next: boolean) => {
    if (!next) {
      setSaving(false);
      return;
    }
    setBusy(true);
    const ok = await mayWriteFoods();
    if (ok) await forgetMealsInHealth();
    setBusy(false);
    if (!ok) {
      toast(NOT_ALLOWED);
      return;
    }
    setSaving(true);
    toast({ title: 'Saving meals to Health Connect', description: 'The last 30 days now, then each new one', variant: 'success' });
  };

  const tapTest = async () => {
    setBusy(true);
    const next = (await mayWriteFoods()) ? await advanceTestMeal(getHealthPort(), test) : null;
    if (next) {
      await saveTestMeal(next);
      queryClient.setQueryData(TEST_MEAL_KEY, next);
    }
    setBusy(false);
    if (!next) toast(NOT_ALLOWED);
    else if (next.step === 'none') toast({ title: 'Test meal removed', description: 'It should go from your health app too', variant: 'success' });
  };

  const remove = (m: PhoneMeal) =>
    Alert.alert(`Remove ${mealName(m.items)}?`, 'From Incline, and from Health Connect if it is there.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () =>
          void setMealDeleted(m.uuid, Date.now()).then(
            () => toast({ title: 'Meal removed', action: { label: 'Undo', onPress: () => void setMealDeleted(m.uuid, null) } }),
            () => toast({ title: 'Couldn’t remove the meal', description: 'Nothing changed. Try again.', variant: 'destructive' }),
          ),
      },
    ]);

  return (
    <Section title="Meals">
      <ListGroup>
        <ListRow
          icon={<Icon icon={Utensils} size={18} color="muted-foreground" />}
          title="Save meals"
          subtitle="Meals you log from Claude: each food with calories, protein, carbs and fat. Edits and deletes follow.">
          <Switch value={saving} disabled={busy} onValueChange={(v) => void toggle(v)} accessibilityLabel="Save meals to Health Connect" />
        </ListRow>
        {meals.map((m) => (
          <ListRow
            key={m.uuid}
            title={mealName(m.items)}
            subtitle={`${mealLine(m)}\n${healthLine(m, saving)}`}
            onPress={() => remove(m)}
            accessibilityLabel={`${mealName(m.items)}, ${mealLine(m)}, ${healthLine(m, saving)}. Tap to remove`}>
            <Icon icon={m.inHealth ? Check : Clock} size={16} color={m.inHealth ? 'success' : 'muted-foreground'} />
          </ListRow>
        ))}
        <ListRow
          icon={<Icon icon={FlaskConical} size={18} color="muted-foreground" />}
          title={TEST_MEAL_COPY[test.step].title}
          subtitle={TEST_MEAL_COPY[test.step].subtitle}
          onPress={() => void tapTest()}
        />
      </ListGroup>
      <Caption className="mt-2">
        {meals.length === 0 ? 'Tell Claude what you ate and it shows up here. ' : ''}Meals sync with your account, so Claude can add them while this phone is off.
      </Caption>
    </Section>
  );
}
