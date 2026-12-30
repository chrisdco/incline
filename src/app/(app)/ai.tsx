import { useRouter } from 'expo-router';

import { AskScreen } from '@/components/ai';
import { FeatureGate } from '@/components/common/feature-gate';

/** Android: the floating AI button opens this full page (the mark animates out of the button). */
export default function AskPage() {
  const router = useRouter();
  return (
    <FeatureGate feature="ai.ask" name="Ask">
      <AskScreen onClose={() => router.back()} />
    </FeatureGate>
  );
}
