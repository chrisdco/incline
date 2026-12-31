import { useEffect, useEffectEvent, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';

import { InitialsAvatar } from '@/components/common/initials-avatar';
import { ListSkeleton } from '@/components/common/skeleton';
import { EmptyState, ErrorState } from '@/components/common/states';
import { Caption, Text, Title } from '@/components/common/text';
import { ListGroup, ListRow, Section } from '@/components/layout';
import { ScreenHeader } from '@/components/layout/screen-header';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/toast';
import { COACH_SCOPES, coachInTheWay, NEVER_SHARED, scopeHint, STARTING_SCOPES, type CoachLink, type CoachScope } from '@/contracts/people/coach';
import { answeredText } from '@/contracts/people/suggestions';
import { useCoachActions, useCoachLinks } from '@/lib/coach';
import { useSuggestionsFresh, useSuggestionsSince } from '@/lib/coach-suggestions';
import { SCREEN_CONTENT } from '@/lib/layout';

/** "12 December", in the phone's own language and order. */
const sinceDay = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });

/** What they suggested, and what I did with it. */
function Suggestions({ since }: { since: number }) {
  const router = useRouter();
  useSuggestionsFresh();
  const list = useSuggestionsSince(since).data ?? [];
  if (!list.length) return null;
  return (
    <Section title="Suggestions">
      <ListGroup>
        {list.map((s) => (
          <ListRow
            key={s.id}
            title={s.title}
            subtitle={`${answeredText(s)}, ${sinceDay(new Date(s.at).toISOString())}`}
            onPress={() => router.push(`/(app)/coach/suggestion/${s.id}` as Href)}>
            {s.status === 'open' ? <Text className="text-sm font-medium text-primary-text">Review</Text> : null}
          </ListRow>
        ))}
      </ListGroup>
    </Section>
  );
}

/**
 * One coach (docs/design/coaching.html, screens 1 and 7): answer their invite,
 * then change what they may do or end it. On an invite the switches are a draft
 * until Accept; afterwards each one saves as it flips.
 */
function Coach({ link, current }: { link: CoachLink; current: CoachLink | null }) {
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
    const ok = await actions.setScope(id, on);
    setBusy(false);
    if (ok) return;
    setScopes(before);
    failed();
  };

  const end = () =>
    Alert.alert(`Stop ${name} coaching you?`, "They stop seeing your training right away, and suggestions you haven't answered are withdrawn. Your workouts, plans and the changes you applied stay.", [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Stop coaching', style: 'destructive', onPress: () => void run(actions.end, 'Coaching ended') },
    ]);

  return (
    <>
      <ScrollView contentContainerStyle={SCREEN_CONTENT}>
        {pending ? (
          <>
            <InitialsAvatar name={name} size={52} />
            <Title className="mt-3">{`${name} wants to coach you`}</Title>
            <Caption className="mt-1">{`Choose what ${name} can do. You can change this or stop at any time.`}</Caption>
          </>
        ) : (
          <View className="mt-2 flex-row items-center gap-3">
            <InitialsAvatar name={name} size={52} />
            <View className="min-w-0 flex-1">
              <Title>{name}</Title>
              <Caption className="mt-0.5">{link.since ? `Your coach since ${sinceDay(link.since)}` : 'Your coach'}</Caption>
            </View>
          </View>
        )}
        <View className="mt-4">
          <ListGroup>
            {COACH_SCOPES.map((s) => (
              <ListRow key={s.id} title={s.label} subtitle={scopeHint(s, name.split(/\s+/)[0]!)}>
                <Switch value={scopes.includes(s.id)} disabled={busy} onValueChange={(on) => void flip(s.id, on)} accessibilityLabel={s.label} />
              </ListRow>
            ))}
          </ListGroup>
        </View>
        <Caption className="mt-3">{NEVER_SHARED}</Caption>
        {pending || !link.since ? null : <Suggestions since={Date.parse(link.since)} />}
      </ScrollView>
      <View className="gap-2 px-4 pb-2 pt-2">
        {pending ? (
          <>
            {current ? (
              <>
                <Caption>{`You can have one coach at a time. Stop with ${current.from_name} first, then come back to accept.`}</Caption>
                <Button variant="outline" onPress={() => router.push(`/(app)/coach/${current.id}` as Href)}>
                  {`Open ${current.from_name}`}
                </Button>
              </>
            ) : (
              <Button disabled={busy} onPress={() => void run(() => actions.answer(true, scopes), `${name} is your coach now`)}>
                Accept
              </Button>
            )}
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
        <Coach key={`${link.id}:${link.status}`} link={link} current={coachInTheWay(links.data ?? [], link)} />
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
