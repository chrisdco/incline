import { View } from 'react-native';

import { Body, Caption, Text } from '@/components/common/text';
import { InitialsAvatar } from '@/components/common/initials-avatar';
import { ListRow, SectionLabel } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
import { describeSets, registeredRule, RULE_LABEL, type CoachingReason } from '@/coaching/reason';
import { describeTargets } from '@/coaching/targets-text';
import type { TrainingSuggestion } from '@/coaching/types';
import { formatWeight } from '@/db/calc';
import type { StepSource } from '@/contracts/coaching/load-step';
import { gradeText } from '@/contracts/coaching/training-rules';

const STEP_FROM: Record<StepSource, string | undefined> = {
  standard: undefined,
  gym: 'From this gym’s plates',
  own: 'Your choice for this exercise',
};

/**
 * "Why this weight?" — compact explanation of a load suggestion.
 * Sentence first, then the inputs the rule saw, then the rule: why we use it
 * and how sure we are (docs/decisions/TRAINING-RULES.md).
 * Read-only: the numbers come from `suggestNextLoad`, this only shows them.
 */
export function ReasonSheet({
  reason,
  coach,
  onUseOwn,
  open,
  onOpenChange,
}: {
  reason: CoachingReason;
  /** Set when the weight is their coach's and not a rule's. */
  coach?: TrainingSuggestion['coach'];
  onUseOwn?: () => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const i = reason.inputs;
  const out = reason.output;
  const rule = registeredRule(reason.rule);
  if (coach && i && out.kind === 'load') {
    const [theirs, own] = [out.weight, coach.instead.weight].map((kg) => formatWeight(kg, i.unit));
    const close = () => onOpenChange(false);
    return (
      <Sheet open={open} onOpenChange={onOpenChange} title={`Why ${theirs}?`}>
        <View className="gap-4 pb-4">
          <View className="flex-row items-center gap-3">
            <InitialsAvatar name={coach.from} size={40} />
            <View className="min-w-0 flex-1">
              <Body className="font-medium text-foreground">{`${coach.from.split(/\s+/)[0]} set this weight`}</Body>
              <Caption className="mt-0.5">{coach.instead.weight > 0 ? `Incline would have said ${own}.` : 'You haven’t done this one before.'}</Caption>
            </View>
          </View>
          <Body>For today only. Next time the weight follows from how today goes.</Body>
          {onUseOwn && coach.instead.weight > 0 && own !== theirs ? (
            <View className="flex-row gap-2">
              <Button variant="outline" className="flex-1" onPress={() => { close(); onUseOwn(); }}>{`Use ${own}`}</Button>
              <Button className="flex-1" onPress={close}>{`Keep ${theirs}`}</Button>
            </View>
          ) : null}
        </View>
      </Sheet>
    );
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Why this weight?">
      <View className="gap-4 pb-4">
        <Body>{reason.sentence}</Body>
        {reason.signals.map((s) => (
          <Caption key={s.rule}>{s.sentence}</Caption>
        ))}
        {i ? (
          <View>
            <SectionLabel>Based on</SectionLabel>
            <ListRow title="Last session" subtitle={lastSubtitle(reason)}>
              <Text className="text-sm tabular-nums text-muted-foreground">
                {describeSets(i.lastSets, i.unit)}
              </Text>
            </ListRow>
            <ListRow title="Rep range" subtitle={i.rangeSource === 'usual' ? 'The reps you usually do' : 'From your routine'}>
              <Text className="text-sm tabular-nums text-muted-foreground">
                {i.targetRepsMin}–{i.targetRepsMax}
              </Text>
            </ListRow>
            <ListRow title="Weight step" subtitle={STEP_FROM[i.incrementSource]}>
              <Text className="text-sm tabular-nums text-muted-foreground">
                {i.increment} {i.unit === 'metric' ? 'kg' : 'lb'}
              </Text>
            </ListRow>
            {i.lastSetRpe != null ? (
              <ListRow title="Last set RPE">
                <Text className="text-sm tabular-nums text-muted-foreground">{i.lastSetRpe}</Text>
              </ListRow>
            ) : null}
            {i.readiness === 'tired' ? (
              <ListRow title="Lighter today">
                <Text className="text-sm text-muted-foreground">Your choice on Home</Text>
              </ListRow>
            ) : null}
            {out.kind === 'load' && out.weight > 0 ? (
              <ListRow title="Today">
                <Text className="text-sm font-semibold tabular-nums text-foreground">
                  {describeTargets(out.targets, i.unit)}
                </Text>
              </ListRow>
            ) : null}
          </View>
        ) : null}
        {rule ? (
          <View className="gap-1">
            <SectionLabel>Why this rule</SectionLabel>
            <Body>{rule.why}</Body>
            <Caption>
              {gradeText(rule.grade)}. {rule.sources.filter((s) => s.basis !== 'log').map((s) => s.label).join('; ')}.
            </Caption>
          </View>
        ) : null}
        <Caption>
          Rule: {RULE_LABEL[reason.rule]} · v{reason.ruleVersion}
        </Caption>
      </View>
    </Sheet>
  );
}

function lastSubtitle(reason: CoachingReason): string | undefined {
  const d = reason.inputs?.daysSinceLast;
  if (d == null) return undefined;
  if (d === 0) return 'Today';
  if (d === 1) return 'Yesterday';
  return `${d} days ago`;
}
