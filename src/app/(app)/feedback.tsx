import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';

import { Chip } from '@/components/common/chip';
import { Caption } from '@/components/common/text';
import { Section } from '@/components/layout';
import { ScreenHeader } from '@/components/layout/screen-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { FEEDBACK_KINDS, FEEDBACK_MAX, type FeedbackKind } from '@/contracts/telemetry/events';
import { sendFeedback } from '@/lib/telemetry/events';
import { SCREEN_CONTENT } from '@/lib/layout';

/**
 * Report a problem, share an idea or ask a question. Saved on the phone first
 * and sent with the next sync, so it's never lost offline. The screen it was
 * opened from goes with it (no workout content).
 */
export default function FeedbackScreen() {
  const router = useRouter();
  const { toast } = useToast();
  const [kind, setKind] = useState<FeedbackKind>('bug');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const meta = FEEDBACK_KINDS.find((k) => k.kind === kind)!;

  const send = async () => {
    if (!text.trim() || sending) return;
    setSending(true);
    const ok = await sendFeedback(kind, text).then(() => true, () => false);
    setSending(false);
    if (!ok) {
      toast({ title: 'Could not save it', description: 'Try again in a moment.', variant: 'destructive' });
      return;
    }
    toast({ title: 'Sent. Thank you', description: 'It goes out with the next sync.', variant: 'success' });
    router.back();
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      <ScreenHeader title="Send feedback" />
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={SCREEN_CONTENT} keyboardShouldPersistTaps="handled">
          <Section first>
            <View className="flex-row flex-wrap gap-2">
              {FEEDBACK_KINDS.map((k) => (
                <Chip key={k.kind} label={k.label} selected={k.kind === kind} onPress={() => setKind(k.kind)} />
              ))}
            </View>
          </Section>
          <Section>
            <Input
              value={text}
              onChangeText={setText}
              placeholder={meta.hint}
              multiline
              textAlignVertical="top"
              maxLength={FEEDBACK_MAX}
              className="h-40 py-3"
              accessibilityLabel={meta.hint}
              autoFocus
            />
            <Caption className="mt-2">The screen you came from is included, nothing from your workouts.</Caption>
          </Section>
          <Button onPress={() => void send()} disabled={!text.trim() || sending} loading={sending}>
            Send
          </Button>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
