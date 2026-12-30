import type { ReactNode } from 'react';
import { useRouter, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/common/states';
import type { FeatureKey } from '@/contracts/access/features';
import { useAccessKnown, useAnyAi, useFeature } from '@/lib/access';

/**
 * A screen whose feature is off for this account (ACCESS.md): say so instead
 * of failing after the first tap. Its buttons are hidden already; this is for
 * the other ways in (an old link, What's new, a widget). Same words as the
 * web's FeatureOff.
 */
export function FeatureGate({ feature, name, children }: { feature: FeatureKey; name: string; children: ReactNode }) {
  return useFeature(feature) ? children : <Off name={name} />;
}

/** The same for a screen that belongs to AI as a whole: its settings, limits, memory. */
export function AiGate({ children }: { children: ReactNode }) {
  return useAnyAi() ? children : <Off name="AI" />;
}

function Off({ name }: { name: string }) {
  const router = useRouter();
  const known = useAccessKnown();
  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <EmptyState
        title={known ? `${name} isn't on for your account` : "Couldn't check your account yet"}
        description={known ? "Your training and everything else work as usual. If you'd like it, send a message." : 'Connect to the internet and open this again. Your training works as usual.'}
        steps={[
          { label: 'Back to training', hint: 'Home', onPress: () => router.navigate('/(app)/(tabs)' as Href) },
          { label: 'Ask for it', hint: 'Send a message to Incline', onPress: () => router.push('/feedback?topic=question' as Href) },
        ]}
      />
    </SafeAreaView>
  );
}
