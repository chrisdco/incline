import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Caption } from '@/components/common/text';
import { Mascot } from '@/components/common/mascot';
import { milestonesMood } from '@/contracts/visual/mascot';
import { EmptyState } from '@/components/common/states';
import { AchievementTile } from '@/components/profile/achievement-tile';
import { useProgressStats } from '@/hooks/use-data';
import { evaluateAchievements } from '@/lib/achievements';
import { SCREEN_CONTENT } from '@/lib/layout';
import { useSettings } from '@/store/settings-store';
import { ScreenHeader } from '@/components/layout/screen-header';

export default function MilestonesScreen() {
  const { data: stats } = useProgressStats();
  const unit = useSettings((s) => s.unit);
  const achievements = evaluateAchievements(stats, unit);
  const unlockedCount = achievements.filter((a) => a.unlocked).length;

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      <ScreenHeader title="Milestones" />

      <ScrollView contentContainerStyle={SCREEN_CONTENT} showsVerticalScrollIndicator={false}>
        <View className="mb-4 flex-row items-center gap-2">
          {/* Holds a flag once anything is unlocked and raises it when all are; the empty state carries the face otherwise. */}
          {achievements.length > 0 ? (
            <Mascot
              mood={milestonesMood(unlockedCount, achievements.length)}
              size={20}
              prop={unlockedCount > 0 ? 'flag' : undefined}
              act={unlockedCount > 0 && unlockedCount >= achievements.length ? 'cheer' : undefined}
            />
          ) : null}
          <Caption>
            {unlockedCount}/{achievements.length} unlocked
          </Caption>
        </View>
        {achievements.length === 0 ? (
          <EmptyState mood="idle" title="No milestones yet" description="Log workouts to unlock badges." />
        ) : (
          <View className="flex-row flex-wrap gap-3">
            {achievements.map((a) => (
              <AchievementTile key={a.id} achievement={a} />
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
