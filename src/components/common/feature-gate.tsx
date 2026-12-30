import type { ReactNode } from 'react';
import { useRouter, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/common/states';
import type { FeatureKey } from '@/contracts/access/features';
import { useFeature } from '@/lib/access';

/**
 * A screen whose feature is off for this account (ACCESS.md): say so instead
 * of failing after the first tap. Its buttons are hidden already; this is for
 * the other ways in (an old link, What's new, a widget). Same words as the
 * web's FeatureOff.
 */
export function FeatureGate({ feature, name, children }: { feature: FeatureKey; name: string; children: ReactNode }) {
  const router = useRouter();
  if (useFeature(feature)) return children;
  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <EmptyState
        title={`${name} isn't on for your account`}
        description="Your training and everything else work as usual. If you'd like it, send a message."
        steps={[
          { label: 'Back to training', hint: 'Home', onPress: () => router.navigate('/(app)/(tabs)' as Href) },
          { label: 'Ask for it', hint: 'Send a message to Incline', onPress: () => router.push('/feedback?topic=question' as Href) },
        ]}
      />
    </SafeAreaView>
  );
}
