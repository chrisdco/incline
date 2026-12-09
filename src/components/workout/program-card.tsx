import { View } from 'react-native';
import { CalendarDays } from 'lucide-react-native';

import { Icon } from '@/components/common/icon';
import { Card } from '@/components/ui/card';
import { Body, Caption, Text } from '@/components/common/text';
import type { Program } from '@/db/types';

/** Plan card in Workouts → Plans; the active plan says so (it drives Home). */
export function ProgramCard({ program, active }: { program: Program; active?: boolean }) {
  const daysPerWeek = program.workouts && program.weeks
    ? Math.ceil(program.workouts.length / program.weeks)
    : 0;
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
      <Body className="mt-1 text-sm text-muted-foreground" numberOfLines={2}>
        {program.description}
      </Body>
      <View className="mt-3 flex-row items-center gap-4">
        <View className="flex-row items-center gap-1.5">
          <Icon icon={CalendarDays} size={14} color="muted-foreground" />
          <Caption>{program.weeks} weeks</Caption>
        </View>
        {daysPerWeek > 0 ? <Caption>· {daysPerWeek} days / week</Caption> : null}
        <Caption>· {program.workouts?.length ?? 0} sessions</Caption>
      </View>
    </Card>
  );
}
