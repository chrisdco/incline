import { useRouter, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/common/states';
import { ScreenHeader } from '@/components/layout/screen-header';

/**
 * Suspended accounts (ACCESS.md §5): says what stopped and what didn't. Shown
 * once per launch; logging keeps working, because the log belongs to the person.
 */
export default function AccessPausedScreen() {
  const router = useRouter();
  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      <ScreenHeader title="Access paused" />
      <EmptyState
        mood="sleep"
        title="Your access is paused"
        description="Ask and connected AI apps are off for now. Your workouts are safe on this phone and you can keep logging."
        steps={[
          { label: 'Keep logging', hint: 'Back to your workouts', onPress: () => router.back() },
          { label: 'Ask why', hint: 'Send a message to Incline', onPress: () => router.push('/feedback?topic=question' as Href) },
          { label: 'Export your data', hint: 'Save a copy of everything', onPress: () => router.push('/export' as Href) },
        ]}
      />
    </SafeAreaView>
  );
}
