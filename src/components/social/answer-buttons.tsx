import { useState } from 'react';
import { View } from 'react-native';

import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import type { Person } from '@/contracts/social/people';
import { useSocialActions } from '@/lib/social';

import { NOTHING_CHANGED } from './follow-button';

/** Someone asked to follow me. A no is never told to them. */
export function AnswerButtons({ person }: { person: Person }) {
  const { toast } = useToast();
  const { answer } = useSocialActions();
  const [busy, setBusy] = useState(false);
  const reply = async (yes: boolean) => {
    setBusy(true);
    const ok = await answer(person.handle, yes);
    setBusy(false);
    if (!ok) return toast(NOTHING_CHANGED);
    toast(yes ? { title: `${person.name} follows you now`, variant: 'success' } : { title: 'Declined', description: "They aren't told." });
  };
  return (
    <View className="flex-row gap-2">
      <Button size="sm" className="flex-1" disabled={busy} onPress={() => void reply(true)} accessibilityLabel={`Accept ${person.name}`}>
        Accept
      </Button>
      <Button size="sm" variant="outline" className="flex-1" disabled={busy} onPress={() => void reply(false)} accessibilityLabel={`Decline ${person.name}`}>
        Decline
      </Button>
    </View>
  );
}
