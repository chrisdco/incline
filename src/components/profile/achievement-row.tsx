import { View } from 'react-native';
import { Check } from 'lucide-react-native';

import { Icon } from '@/components/common/icon';
import { Body, Caption } from '@/components/common/text';
import type { AchievementStatus } from '@/lib/achievements';

/** A milestone as a row: a tick when it's done, how far along when it isn't. */
export function AchievementRow({ achievement }: { achievement: AchievementStatus }) {
  const { unlocked, title, description, progress, current, target } = achievement;
  const pct = Math.round(progress * 100);
  const count = `${Math.round(current).toLocaleString()} of ${target.toLocaleString()}`;
  return (
    <View className="py-3" accessible accessibilityLabel={`${title}. ${description}. ${unlocked ? 'Done' : count}`}>
      <View className="flex-row items-center gap-3">
        <View className="min-w-0 flex-1">
          <Body className="font-medium text-foreground">{title}</Body>
          <Caption className="mt-0.5">{description}</Caption>
        </View>
        {unlocked ? <Icon icon={Check} size={18} color="primary" /> : <Caption className="tabular-nums">{count}</Caption>}
      </View>
      {!unlocked ? (
        <View className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
          <View className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
        </View>
      ) : null}
    </View>
  );
}
