import { useEffect, useEffectEvent, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Check } from 'lucide-react-native';

import { whenPhrase } from '@/coaching/reason';
import { Icon } from '@/components/common/icon';
import { InitialsAvatar } from '@/components/common/initials-avatar';
import { ListSkeleton } from '@/components/common/skeleton';
import { EmptyState, ErrorState } from '@/components/common/states';
import { Body, Caption, Text } from '@/components/common/text';
import { FlushGroup, Section } from '@/components/layout';
import { ScreenHeader } from '@/components/layout/screen-header';
import { Button } from '@/components/ui/button';
import { Tappable } from '@/components/ui/tappable';
import { useToast } from '@/components/ui/toast';
import { minutesText, sinceText, startsOn, type Suggestion, type SuggestionLine, type SuggestionStatus } from '@/contracts/people/suggestions';
import { applySuggestion, keepMine, linesOf, markSuggestionSeen, rowsWith, undoSuggestion, type Applied, type LoadPrefs, type SuggestionLook } from '@/db/queries/coach-suggestions';
import { useNowMs } from '@/hooks/use-day-clock';
import { cn } from '@/lib/cn';
import { useLoadPrefs, useSendAnswers, useSuggestionLook, useSuggestionsFresh } from '@/lib/coach-suggestions';
import { SCREEN_CONTENT } from '@/lib/layout';
import { writeOrSay } from '@/lib/write-or-say';

/**
 * A coach's changes to one routine (docs/design/coaching.html, screens 3 and 4):
 * old and new side by side, each line a choice. Nothing of the person's own is
 * overwritten unasked, and what they apply can be undone.
 */
export default function SuggestionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const prefs = useLoadPrefs();
  const fresh = useSuggestionsFresh();
  const { data: look, error, loading, refetch } = useSuggestionLook(id, prefs);
  const s = look?.suggestion;
  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      <ScreenHeader title={s ? `Changes to ${s.title}` : 'Suggested changes'} />
      {look && s?.status === 'open' && look.body ? (
        <Review key={s.id} look={look} body={look.body} prefs={prefs} />
      ) : (
        <View className="flex-1 px-4 pt-4">
          {loading || (!look && fresh.isFetching) ? (
            <ListSkeleton count={3} />
          ) : error || (!look && fresh.isError) ? (
            <ErrorState title="Couldn’t load this suggestion" description="Check your connection and try again." onRetry={() => void fresh.refetch().then(refetch)} />
          ) : (
            <EmptyState mood="idle" {...(s?.status === 'open' ? UNREADABLE : over(s?.status, s?.from ?? 'Your coach'))} actionLabel="Go back" onAction={() => router.back()} />
          )}
        </View>
      )}
    </SafeAreaView>
  );
}

const UNREADABLE = { title: 'Update Incline to see this', description: 'This suggestion was made for a newer version of the app. Nothing was changed.' };

/** Answered already, here or on another phone, or no longer there to answer. */
function over(status: SuggestionStatus | undefined, from: string) {
  if (status === 'applied' || status === 'part') return { title: 'You applied this', description: 'Your routine has the changes you picked. Older versions are in the routine’s history.' };
  if (status === 'kept') return { title: 'You kept your own', description: 'Your routine stayed as it was.' };
  if (status === 'replaced') return { title: 'There is a newer one', description: `${from} sent another suggestion for this routine.` };
  return { title: 'Nothing to answer here', description: 'This suggestion was taken back. Your routine is as it was.' };
}

function Review({ look, body, prefs }: { look: SuggestionLook; body: Suggestion; prefs: LoadPrefs }) {
  const router = useRouter();
  const { toast } = useToast();
  const now = useNowMs();
  const send = useSendAnswers();
  const { id, from, title, reason, at, templateId } = look.suggestion;
  const [flipped, setFlipped] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);

  const seen = useEffectEvent(() => void markSuggestionSeen(id).then(send, () => null));
  useEffect(() => seen(), []);

  const gone = templateId === null;
  const lines = gone ? [] : linesOf(body, look, prefs);
  const ticked = (l: SuggestionLine) => flipped[l.key] ?? startsOn(l);
  const on = new Set(lines.filter(ticked).map((l) => l.key));
  const touched = new Set(lines.map((l) => l.key));
  const same = look.current.filter((r) => !touched.has(r.id));
  const first = from.split(/\s+/)[0]!;
  const facts = [
    on.size > 0 ? minutesText(look.current, rowsWith(body, look, prefs, on)) : null,
    look.plans.length > 1 ? `Used in your plans ${look.plans.join(' and ')}` : null,
    look.training ? `You’re training ${title} now. Changes count from next time` : null,
  ].filter(Boolean);

  const undo = (a: Applied) => writeOrSay(toast, 'Couldn’t undo it', 'coach.undo', () => undoSuggestion(a)).then((ok) => { if (ok) send(); });

  const apply = async () => {
    setBusy(true);
    let applied: Applied | null = null;
    const ok = await writeOrSay(toast, 'Couldn’t change the routine', 'coach.apply', async () => {
      applied = await applySuggestion(id, on, look.usual, prefs);
    });
    setBusy(false);
    // Answered elsewhere in the meantime: the page says how.
    if (!ok || !applied) return;
    const done: Applied = applied;
    send();
    if (gone || lines.length) toast({ title: done.created ? `${title} saved` : `${title} changed`, variant: 'success', action: { label: 'Undo', onPress: () => void undo(done) } });
    router.back();
  };

  const keep = async () => {
    setBusy(true);
    const ok = await writeOrSay(toast, 'Couldn’t save your answer', 'coach.keep', () => keepMine(id));
    setBusy(false);
    if (!ok) return;
    send();
    toast({ title: gone ? 'Nothing was added' : `${title} stays as it is` });
    router.back();
  };

  return (
    <>
      <ScrollView className="flex-1" contentContainerStyle={SCREEN_CONTENT}>
        <View className="mt-2 flex-row gap-3">
          <InitialsAvatar name={from} size={40} />
          <View className="min-w-0 flex-1">
            <Caption>{`${from}, ${whenPhrase(at, now)}`}</Caption>
            <Body className="mt-0.5 text-foreground">{reason}</Body>
          </View>
        </View>
        {gone ? (
          <>
            <Body className="mt-6">{`${title} isn’t in your routines any more. You can save ${first}’s version as a new one.`}</Body>
            <Section title={body.after.length === 1 ? '1 exercise' : `${body.after.length} exercises`}>
              <FlushGroup>
                {body.after.map((r) => (
                  <View key={r.id} className="min-h-12 flex-row items-center justify-between gap-3 py-2">
                    <Body className="min-w-0 flex-1 text-foreground" numberOfLines={2}>{r.name}</Body>
                    <Text className="text-sm tabular-nums text-muted-foreground">{`${r.sets} × ${r.repsMin === r.repsMax ? r.repsMin : `${r.repsMin}–${r.repsMax}`}`}</Text>
                  </View>
                ))}
              </FlushGroup>
            </Section>
          </>
        ) : lines.length === 0 ? (
          <Body className="mt-6">{`${title} is like this already. There is nothing to change.`}</Body>
        ) : (
          <Section title={`${lines.length} change${lines.length === 1 ? '' : 's'}`}>
            <FlushGroup>
              {lines.map((l) => (
                <Line key={l.key} line={l} on={on.has(l.key)} since={sinceText(l, now)} onPress={() => setFlipped((f) => ({ ...f, [l.key]: !on.has(l.key) }))} />
              ))}
            </FlushGroup>
            {facts.length ? <Caption className="mt-2">{`${facts.join('. ')}.`}</Caption> : null}
          </Section>
        )}
        {lines.length > 0 && same.length > 0 ? (
          <Section title="Stays the same">
            <Caption>{same.map((r) => r.name).join(', ')}</Caption>
          </Section>
        ) : null}
      </ScrollView>
      <View className="gap-1 border-t border-divider bg-background px-4 pb-2 pt-3">
        {gone || lines.length === 0 || on.size > 0 ? (
          <Button size="lg" disabled={busy} onPress={() => void apply()}>
            {gone ? 'Save as a new routine' : lines.length === 0 ? 'Done' : `Apply ${on.size} change${on.size === 1 ? '' : 's'}`}
          </Button>
        ) : null}
        {gone || lines.length > 0 ? (
          <Button variant={on.size > 0 || gone ? 'ghost' : 'default'} size={on.size > 0 || gone ? 'default' : 'lg'} disabled={busy} onPress={() => void keep()}>
            {gone ? 'No thanks' : 'Keep mine'}
          </Button>
        ) : null}
      </View>
    </>
  );
}

function Line({ line, on, since, onPress }: { line: SuggestionLine; on: boolean; since: string | null; onPress: () => void }) {
  return (
    <Tappable
      onPress={onPress}
      pressedOpacity={0.7}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={[`${line.name}: ${line.to}`, line.was, since].filter(Boolean).join(', ')}
      className="min-h-14 flex-row items-center gap-3 py-3">
      <View className={cn('h-6 w-6 items-center justify-center rounded-md border-2', on ? 'border-primary bg-primary' : 'border-muted-foreground')}>
        {on ? <Icon icon={Check} size={16} color="primary-foreground" /> : null}
      </View>
      <View className="min-w-0 flex-1">
        <Body className={cn('font-medium', on ? 'text-foreground' : 'text-muted-foreground')} numberOfLines={2}>{line.name}</Body>
        {since ? <Caption className="mt-0.5 text-foreground">{since}</Caption> : null}
      </View>
      <View className="max-w-[50%] items-end">
        <Text className={cn('text-right text-base font-medium tabular-nums', on ? 'text-foreground' : 'text-muted-foreground')}>{line.to}</Text>
        <Caption className="mt-0.5 text-right tabular-nums">{line.was}</Caption>
      </View>
    </Tappable>
  );
}
