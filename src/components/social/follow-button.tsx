import { useState } from 'react';
import { Alert } from 'react-native';

import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { FOLLOW_REFUSAL, followButton, leaveQuestion, type Person } from '@/contracts/social/people';
import { useSocialActions } from '@/lib/social';

export const NOTHING_CHANGED = { title: 'Nothing changed', description: 'Check your connection and try again.', variant: 'destructive' } as const;

/** Where I stand with someone, and the one thing I can do about it. */
export function FollowButton({ person, className }: { person: Person; className?: string }) {
  const { toast } = useToast();
  const actions = useSocialActions();
  const [busy, setBusy] = useState(false);
  const { label, action, strong } = followButton(person);

  const run = async () => {
    setBusy(true);
    if (action === 'follow') {
      const answer = await actions.follow(person.handle);
      if (!answer) toast(NOTHING_CHANGED);
      else if (answer !== 'following' && answer !== 'requested') toast({ title: FOLLOW_REFUSAL[answer], variant: 'destructive' });
    } else if (!(await actions[action](person.handle))) toast(NOTHING_CHANGED);
    setBusy(false);
  };

  const press = () => {
    const ask = action === 'unfollow' ? leaveQuestion(person) : null;
    if (!ask) return void run();
    Alert.alert(ask.title, ask.body, [
      { text: 'Cancel', style: 'cancel' },
      { text: ask.confirm, style: 'destructive', onPress: () => void run() },
    ]);
  };

  return (
    <Button size="sm" variant={strong ? 'default' : 'outline'} loading={busy} className={className} onPress={press} accessibilityLabel={`${label}, ${person.name}`}>
      {label}
    </Button>
  );
}
