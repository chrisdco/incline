import { useState } from 'react';
import { useRouter, type Href } from 'expo-router';

import { ListGroup, ListRow, Section } from '@/components/layout';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/toast';
import type { SocialMe } from '@/contracts/social/people';
import { useCommentActions } from '@/lib/comments';
import { useSocialActions, useSocialMe } from '@/lib/social';

import { NOTHING_CHANGED } from './follow-button';

/** Friends in Settings → Privacy. Nothing here until the server has answered: a switch must show the truth. */
export function FriendsPrivacy() {
  const router = useRouter();
  const { toast } = useToast();
  const me = useSocialMe().data;
  const { set } = useSocialActions();
  const { turn } = useCommentActions(null);
  const [busy, setBusy] = useState(false);
  if (!me) return null;
  const change = async (patch: Partial<Pick<SocialMe, 'on' | 'findable' | 'shareOlder'>>) => {
    setBusy(true);
    const now = await set(patch);
    setBusy(false);
    if (!now) toast(NOTHING_CHANGED);
  };
  const changeComments = async (on: boolean) => {
    setBusy(true);
    const ok = await turn(on);
    setBusy(false);
    if (!ok) toast(NOTHING_CHANGED);
  };
  if (!me.on) {
    return (
      <Section title="Friends">
        <ListGroup>
          <ListRow title="Friends is off" subtitle="Nobody can find you or see anything of yours." onPress={() => router.push('/(app)/people' as Href)} />
        </ListGroup>
      </Section>
    );
  }
  return (
    <Section title="Friends">
      <ListGroup>
        <ListRow title="Friends" subtitle="Off hides you from everyone at once. Your followers come back when you turn it on again.">
          <Switch value disabled={busy} onValueChange={(on) => void change({ on })} accessibilityLabel="Friends" />
        </ListRow>
        <ListRow title="Found by name" subtitle={me.findable ? 'People can search for your name' : `Only by your exact username, @${me.handle}`}>
          <Switch value={me.findable} disabled={busy} onValueChange={(findable) => void change({ findable })} accessibilityLabel="Found by name" />
        </ListRow>
        <ListRow title="Share older workouts" subtitle={me.shareOlder ? 'Followers see all your workouts' : 'Followers see workouts since you turned on Friends'}>
          <Switch value={me.shareOlder} disabled={busy} onValueChange={(shareOlder) => void change({ shareOlder })} accessibilityLabel="Share older workouts" />
        </ListRow>
        <ListRow title="Comments" subtitle={me.comments ? 'Whoever can see a workout can write under it' : 'Nobody can write under your workouts. What was written is hidden, not deleted.'}>
          <Switch value={me.comments} disabled={busy} onValueChange={(on) => void changeComments(on)} accessibilityLabel="Comments under your workouts" />
        </ListRow>
        <ListRow title="Blocked" subtitle="People you blocked" onPress={() => router.push('/(app)/people/list/blocked' as Href)} />
      </ListGroup>
    </Section>
  );
}
