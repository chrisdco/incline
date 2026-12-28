import { View } from 'react-native';

import { Card } from '@/components/ui/card';
import { Body, Caption, Text } from '@/components/common/text';
import type { Program } from '@/db/types';

/** Plan card in Workouts → Plans; the active plan says so (it drives Home). */
export function ProgramCard({ program, active }: { program: Program; active?: boolean }) {
  const weeks = program.weeks ?? 0;
  const sessions = program.workouts?.length ?? 0;
  const perWeek = weeks > 0 ? Math.round(sessions / weeks) : 0;
  const facts = [
    weeks > 0 ? `${weeks} week${weeks === 1 ? '' : 's'}` : null,
    perWeek > 0 ? `${perWeek} day${perWeek === 1 ? '' : 's'} a week` : null,
    `${sessions} session${sessions === 1 ? '' : 's'}`,
  ].filter(Boolean);
  return (
    <Card>
      <View className="flex-row items-center justify-between gap-2">
        <Text className="flex-1 text-base font-semibold text-foreground">{program.name}</Text>
        {active ? (
          <Caption className="font-medium text-primary-text">Active</Caption>
        ) : program.isCustom ? (
          <Caption className="text-muted-foreground">Custom</Caption>
        ) : null}
      </View>
      {program.description ? (
        <Body className="mt-1 text-sm text-muted-foreground" numberOfLines={2}>
          {program.description}
        </Body>
      ) : null}
      <Caption className="mt-2">{facts.join(' · ')}</Caption>
    </Card>
  );
}
