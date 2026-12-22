import { useState } from 'react';
import { View } from 'react-native';

import { Body, Caption } from '@/components/common/text';
import { SectionLabel } from '@/components/layout';
import { Chip } from '@/components/common/chip';
import { Button } from '@/components/ui/button';
import { READINESS_OPTIONS } from '@/coaching/readiness';
import type { ReadinessLevel } from '@/coaching/types';
import type { HealthSnapshot } from '@/health/readiness';

/**
 * Optional daily check-in. Never blocks starting a workout. With Health
 * Connect on, the readiness rule's read (sleep, HRV, resting HR vs the
 * user's own baseline) shows as a suggestion; the user still picks. Until
 * Health has enough, `status` says so ("Learning your usual (2/5 days)")
 * instead of the card saying nothing about Health at all.
 */
export function ReadinessCheckIn({
  value,
  onChange,
  suggestion,
  status,
}: {
  value: ReadinessLevel | null;
  onChange: (level: ReadinessLevel) => void;
  suggestion?: HealthSnapshot['suggestion'];
  /** healthStatusLine(): what Health hasn't sent yet, or the baseline still being learned. */
  status?: string | null;
}) {
  const [changing, setChanging] = useState(false);
  const picked = READINESS_OPTIONS.find((o) => o.level === value);
  // Answered: one line that says so, with the way back to the choices.
  if (picked && !changing) {
    return (
      <View className="mb-4 flex-row items-center gap-3 rounded-2xl bg-surface1 px-4 py-3">
        <View className="min-w-0 flex-1">
          <Body className="font-medium text-foreground">{`Today you feel: ${picked.label}`}</Body>
          <Caption className="mt-0.5">{picked.hint}</Caption>
        </View>
        <Button size="sm" variant="ghost" onPress={() => setChanging(true)} accessibilityLabel="Change how you feel today">
          Change
        </Button>
      </View>
    );
  }
  const suggested = suggestion ? READINESS_OPTIONS.find((o) => o.level === suggestion.level) : undefined;
  return (
    <View className="mb-4 rounded-2xl bg-surface1 px-4 py-3">
      <SectionLabel>How do you feel?</SectionLabel>
      {suggestion && suggested ? (
        <Caption className="mb-3" accessibilityLabel={`${suggestion.signals.map((s) => s.text).join(', ')}. Suggests ${suggested.label}.`}>
          {suggestion.signals.map((s) => s.text).join(' · ')} · suggests <Caption className="font-medium text-foreground">{suggested.label}</Caption>
        </Caption>
      ) : (
        <Caption className="mb-3">Optional. Tired makes today’s suggested weights lighter.</Caption>
      )}
      {status ? <Caption className="-mt-2 mb-3">{status}</Caption> : null}
      <View className="flex-row flex-wrap gap-2">
        {READINESS_OPTIONS.map((o) => (
          <Chip
            key={o.level}
            size="sm"
            label={o.label}
            selected={value === o.level}
            onPress={() => {
              setChanging(false);
              onChange(o.level);
            }}
          />
        ))}
      </View>
    </View>
  );
}
