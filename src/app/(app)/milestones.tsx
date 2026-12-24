import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Caption } from '@/components/common/text';
import { Mascot } from '@/components/common/mascot';
import { milestonesMood } from '@/contracts/visual/mascot';
import { EmptyState } from '@/components/common/states';
import { FlushGroup, Section } from '@/components/layout';
import { AchievementRow } from '@/components/profile/achievement-row';
import { useProgressStats } from '@/hooks/use-data';
import { evaluateAchievements } from '@/lib/achievements';
import { SCREEN_CONTENT } from '@/lib/layout';
import { useSettings } from '@/store/settings-store';
import { ScreenHeader } from '@/components/layout/screen-header';

export default function MilestonesScreen() {
  const { data: stats } = useProgressStats();
  const unit = useSettings((s) => s.unit);
  const showStreaks = useSettings((s) => s.showStreaks);
  const achievements = evaluateAchievements(stats, unit, showStreaks);
  const done = achievements.filter((a) => a.unlocked);
  // Closest first: the one a next workout can finish is on top.
  const next = achievements.filter((a) => !a.unlocked).sort((a, b) => b.progress - a.progress);
  const unlockedCount = done.length;

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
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
            {unlockedCount} of {achievements.length} done
          </Caption>
        </View>
        {achievements.length === 0 ? (
          <EmptyState mood="idle" title="No milestones yet" description="Log workouts to unlock badges." />
        ) : (
          <>
            {next.length > 0 ? (
              <Section title="Next" first>
                <FlushGroup>
                  {next.map((a) => (
                    <AchievementRow key={a.id} achievement={a} />
                  ))}
                </FlushGroup>
              </Section>
            ) : null}
            {done.length > 0 ? (
              <Section title="Done" first={next.length === 0}>
                <FlushGroup>
                  {done.map((a) => (
                    <AchievementRow key={a.id} achievement={a} />
                  ))}
                </FlushGroup>
              </Section>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
