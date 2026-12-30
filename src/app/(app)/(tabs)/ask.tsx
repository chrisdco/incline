import { AskScreen } from '@/components/ai';
import { FeatureGate } from '@/components/common/feature-gate';

/** iOS: the separate AI tab (search role). Android opens `/ai` as a sheet instead. */
export default function AskTab() {
  return (
    <FeatureGate feature="ai.ask" name="Ask">
      <AskScreen />
    </FeatureGate>
  );
}
