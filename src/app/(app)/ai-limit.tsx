import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AiGate } from '@/components/common/feature-gate';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Brain, KeyRound } from 'lucide-react-native';

import { useAppAuth } from '@/auth/use-app-auth';
import { Icon } from '@/components/common/icon';
import { Body, Caption, Text } from '@/components/common/text';
import { ListRow, SectionLabel } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/toast';
import { boostText, isMeterId, NEAR_LIMIT_SHARE, REQUEST_REASON_MAX, requestStatusText, resetsInText, usedShare, usedText, type MeterId } from '@/contracts/ai/usage';
import { AI_USAGE_KEY, fetchMyUsage, requestMoreAi, type MeterQuota } from '@/lib/ai-usage';
import { SCREEN_CONTENT } from '@/lib/layout';
import { useAiSettings } from '@/ai/byok';

/**
 * AI limits (docs/decisions/AI-USAGE.md): what each AI feature allows per day,
 * how much is used, when it resets, and a way to ask for more. Opened from the
 * "limit reached" card in Ask, the AI fallback notice, and AI settings.
 * Numbers come from the server that enforces them; nothing is cached here.
 */
function MeterRow({ q }: { q: MeterQuota }) {
  const share = usedShare(q);
  return (
    <View className="gap-1.5 py-3">
      <View className="flex-row items-baseline justify-between gap-3">
        <Text className="min-w-0 flex-1 font-medium" numberOfLines={1}>
          {q.label}
        </Text>
        <Caption className="tabular-nums">{usedText(q)}</Caption>
      </View>
      <Progress value={share * 100} indicatorClass={share >= 1 ? 'bg-destructive' : share >= NEAR_LIMIT_SHARE ? 'bg-warning' : undefined} />
      <Caption className="text-xs">{q.used > 0 ? `Resets ${resetsInText(q.resetsAt)}` : 'Not used in the last 24 hours'}</Caption>
    </View>
  );
}

export default function AiLimitScreen() {
  return (
    <AiGate>
      <AiLimit />
    </AiGate>
  );
}

function AiLimit() {
  const router = useRouter();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { isSignedIn, getToken } = useAppAuth();
  const params = useLocalSearchParams<{ meter?: string }>();
  const usage = useQuery({ queryKey: AI_USAGE_KEY, queryFn: () => fetchMyUsage(getToken), enabled: isSignedIn, staleTime: 0 });
  const deepThinking = useAiSettings((s) => s.deepThinking);
  const setDeepThinking = useAiSettings((s) => s.setDeepThinking);
  const [reason, setReason] = useState('');
  const [sending, setSending] = useState(false);

  const meters = usage.data?.meters ?? [];
  // Ask about the meter the person came from, else the one closest to its limit.
  const target: MeterId | null = isMeterId(params.meter)
    ? params.meter
    : ([...meters].sort((a, b) => usedShare(b) - usedShare(a))[0]?.meter ?? null);
  const pending = usage.data?.request?.status === 'pending' ? usage.data.request : null;
  const last = usage.data?.request ?? null;

  const send = async () => {
    if (!target) return;
    setSending(true);
    const res = await requestMoreAi(getToken, target, reason);
    setSending(false);
    if (!res.ok) {
      toast({ title: res.error === 'offline' ? 'You are offline. Try again when connected.' : "Couldn't send the request. Try again.", variant: 'destructive' });
      return;
    }
    setReason('');
    toast({ title: res.existing ? 'Your earlier request is still waiting' : 'Request sent', variant: 'success' });
    void queryClient.invalidateQueries({ queryKey: AI_USAGE_KEY });
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={[]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ ...SCREEN_CONTENT, paddingBottom: 40 }}>
        <Caption className="mb-2">
          Incline AI is free while we test it, so each feature has a daily allowance. Each one resets 24 hours after its first use.
        </Caption>

        <SectionLabel className="mt-4">Today</SectionLabel>
        {usage.data && boostText(usage.data.multiplier, usage.data.boost_until) ? (
          <Caption className="mb-2 text-primary">{boostText(usage.data.multiplier, usage.data.boost_until)}</Caption>
        ) : null}
        <Card>
          {!isSignedIn ? (
            <Caption className="py-3">Sign in to see your AI limits.</Caption>
          ) : usage.isPending ? (
            <Caption className="py-3">Loading…</Caption>
          ) : usage.isError ? (
            <View className="gap-2 py-3">
              <Caption>{usage.error.message === 'offline' ? 'Connect to the internet to see your limits.' : "Couldn't load your limits."}</Caption>
              <Button variant="outline" size="sm" onPress={() => void usage.refetch()}>
                Try again
              </Button>
            </View>
          ) : meters.length ? (
            meters.map((q) => <MeterRow key={q.meter} q={q} />)
          ) : (
            <Caption className="py-3">No AI features are turned on for this account.</Caption>
          )}
        </Card>

        {isSignedIn && usage.data && target ? (
          <>
            <SectionLabel className="mt-6">Need more?</SectionLabel>
            <Card>
              {pending ? (
                <Body className="py-3">{requestStatusText(pending)}</Body>
              ) : (
                <View className="gap-3 py-3">
                  {last ? <Caption>{requestStatusText(last)}</Caption> : null}
                  <Caption>Ask for a higher limit. Saying what you use it for helps decide.</Caption>
                  <Input
                    value={reason}
                    onChangeText={setReason}
                    placeholder="Optional: what do you use it for?"
                    maxLength={REQUEST_REASON_MAX}
                    multiline
                    accessibilityLabel="Reason for more AI use"
                  />
                  <Button onPress={() => void send()} disabled={sending}>
                    {sending ? 'Sending…' : 'Request more'}
                  </Button>
                </View>
              )}
            </Card>
          </>
        ) : null}

        {usage.data?.tier === 'owner' ? (
          <>
            <SectionLabel className="mt-6">Owner</SectionLabel>
            <Card>
              <ListRow
                icon={<Icon icon={Brain} size={18} color="muted-foreground" />}
                title="Think harder in Ask"
                subtitle="Ask tries the deep model first (about 20 a day), then the usual ones"
              >
                <Switch value={deepThinking} onValueChange={setDeepThinking} accessibilityLabel="Think harder in Ask" />
              </ListRow>
            </Card>
          </>
        ) : null}

        <SectionLabel className="mt-6">No limit</SectionLabel>
        <Card>
          <ListRow
            icon={<Icon icon={KeyRound} size={18} color="muted-foreground" />}
            title="Use your own key"
            subtitle="Calls with your own AI key don't count against these limits"
            onPress={() => router.push('/(app)/ai-settings' as Href)}
          />
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}
