import { useState } from 'react';
import { View } from 'react-native';
import { useRouter, type Href } from 'expo-router';

import { Body, Caption, Title } from '@/components/common/text';
import { ListGroup, ListRow } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import type { SocialMe } from '@/contracts/social/people';
import { useSocialActions } from '@/lib/social';

import { NOTHING_CHANGED } from './follow-button';

/** Before Friends is on: what changes, said before anything does. */
export function FriendsOff({ me }: { me: SocialMe }) {
  const router = useRouter();
  const { toast } = useToast();
  const { set } = useSocialActions();
  const [busy, setBusy] = useState(false);
  const turnOn = async () => {
    setBusy(true);
    const now = await set({ on: true });
    setBusy(false);
    if (!now?.on) toast(NOTHING_CHANGED);
  };
  return (
    <View className="gap-4 pt-2">
      <View>
        <Title>Train with friends</Title>
        <Body className="mt-1 text-muted-foreground">Follow each other and see the workouts you both choose to share.</Body>
      </View>
      <ListGroup>
        <ListRow title="You decide who follows" subtitle="Your account is private unless you change it: people ask, you answer." />
        <ListRow title="From today on" subtitle="Followers see workouts you log from now. You can share older ones too." />
        <ListRow title="Some things stay yours" subtitle="Notes, workout and progress photos, body weight and measurements are never shown here." />
      </ListGroup>
      {me.handle ? (
        <Button loading={busy} onPress={() => void turnOn()}>
          Turn on Friends
        </Button>
      ) : (
        <Button onPress={() => router.push('/(app)/edit-profile?focus=handle' as Href)}>Pick a username first</Button>
      )}
      <Caption>{me.handle ? `People can find you by name or as @${me.handle}. ` : 'Friends find each other by username. '}They see your name, photo, banner and bio. You can turn this off at any time in Privacy.</Caption>
    </View>
  );
}
