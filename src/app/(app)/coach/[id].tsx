import { useEffect, useEffectEvent, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { InitialsAvatar } from '@/components/common/initials-avatar';
import { ListSkeleton } from '@/components/common/skeleton';
import { EmptyState, ErrorState } from '@/components/common/states';
import { Caption, Title } from '@/components/common/text';
import { ListGroup, ListRow } from '@/components/layout';
import { ScreenHeader } from '@/components/layout/screen-header';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/toast';
import { COACH_SCOPES, NEVER_SHARED, STARTING_SCOPES, type CoachLink, type CoachScope } from '@/contracts/people/coach';
import { useCoachActions, useCoachLinks } from '@/lib/coach';
import { SCREEN_CONTENT } from '@/lib/layout';

/**
 * One coach (docs/design/img/people-dark.png, screen 1): answer their invite,
 * then change what they see or end it. On an invite the switches are a draft
 * until Accept; afterwards each one saves as it flips.
 */
function Coach({ link }: { link: CoachLink }) {
  const router = useRouter();
  const { toast } = useToast();
  const actions = useCoachActions(link.id);
  const pending = link.status === 'pending';
  const [scopes, setScopes] = useState<CoachScope[]>(pending ? STARTING_SCOPES : link.scopes);
  const [busy, setBusy] = useState(false);
  const name = link.from_name;

  const seen = useEffectEvent(() => void actions.markSeen());
  useEffect(() => seen(), []);

  const failed = () => toast({ title: 'Nothing changed', description: 'Check your connection and try again.', variant: 'destructive' });

  const run = async (work: () => Promise<boolean>, done: string) => {
    setBusy(true);
    const ok = await work();
    setBusy(false);
    if (!ok) return failed();
    toast({ title: done, variant: 'success' });
    router.back();
  };

  const flip = async (id: CoachScope, on: boolean) => {
    const before = scopes;
    const next = COACH_SCOPES.map((s) => s.id).filter((s) => (s === id ? on : before.includes(s)));
    setScopes(next);
    if (pending) return;
    setBusy(true);
    const ok = await actions.setScopes(next);
    setBusy(false);
    if (ok) return;
    setScopes(before);
    failed();
  };

  const end = () =>
    Alert.alert(`Stop ${name} coaching you?`, 'They stop seeing your training right away. Your workouts and plans stay as they are.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Stop coaching', style: 'destructive', onPress: () => void run(actions.end, 'Coaching ended') },
    ]);

  return (
    <>
      <ScrollView contentContainerStyle={SCREEN_CONTENT}>
        <InitialsAvatar name={name} size={52} />
        <Title className="mt-3">{pending ? `${name} wants to coach you` : name}</Title>
        <Caption className="mt-1">{pending ? `Choose what ${name} can see. You can change this or stop at any time.` : 'Your coach. Changes here take effect right away.'}</Caption>
        <View className="mt-4">
          <ListGroup>
            {COACH_SCOPES.map((s) => (
              <ListRow key={s.id} title={s.label} subtitle={s.hint}>
                <Switch value={scopes.includes(s.id)} disabled={busy} onValueChange={(on) => void flip(s.id, on)} accessibilityLabel={s.label} />
              </ListRow>
            ))}
          </ListGroup>
        </View>
        <Caption className="mt-3">{NEVER_SHARED}</Caption>
      </ScrollView>
      <View className="gap-2 px-4 pb-2 pt-2">
        {pending ? (
          <>
            <Button disabled={busy} onPress={() => void run(() => actions.answer(true, scopes), `${name} is your coach now`)}>
              Accept
            </Button>
            <Button variant="ghost" disabled={busy} onPress={() => void run(() => actions.answer(false, []), 'Declined. Nothing is shared.')}>
              Decline
            </Button>
          </>
        ) : (
          <Button variant="outline" disabled={busy} onPress={end}>
            Stop coaching
          </Button>
        )}
      </View>
    </>
  );
}

export default function CoachScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const links = useCoachLinks();
  const link = links.data?.find((l) => l.id === id);
  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <ScreenHeader title={link?.status === 'pending' ? 'Coach invite' : 'Your coach'} />
      {link ? (
        // Accepting elsewhere changes what the switches mean, so start over from what is stored.
        <Coach key={`${link.id}:${link.status}`} link={link} />
      ) : (
        <View className="flex-1 px-4 pt-4">
          {links.isPending || links.isFetching ? (
            <ListSkeleton count={3} />
          ) : links.isError ? (
            <ErrorState onRetry={() => void links.refetch()} />
          ) : (
            <EmptyState mood="idle" title="Nothing to answer here" description="This invite was taken back, or the coaching ended. Nothing is shared." actionLabel="Go back" onAction={() => router.back()} />
          )}
        </View>
      )}
    </SafeAreaView>
  );
}
