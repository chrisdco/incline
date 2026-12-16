import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';

import { Chip } from '@/components/common/chip';
import { Caption, Text } from '@/components/common/text';
import { Section } from '@/components/layout';
import { ScreenHeader } from '@/components/layout/screen-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { isTopic, MESSAGE_MAX, parseSubject, THREAD_TOPICS, threadTitle, type ThreadTopic } from '@/contracts/people/threads';
import { SCREEN_CONTENT } from '@/lib/layout';
import { useDraft } from '@/lib/message-drafts';
import { useSendMessage } from '@/lib/messages';

/**
 * Start a conversation with Incline: a problem, an idea or a question, from
 * Settings or from the workout, exercise or plan it is about (messageHref).
 * Saved on the phone first; the conversation opens right after.
 */
export default function NewMessageScreen() {
  const router = useRouter();
  const { toast } = useToast();
  const params = useLocalSearchParams<{ topic?: string; type?: string; id?: string; label?: string }>();
  const subject = parseSubject(params);
  const [topic, setTopic] = useState<ThreadTopic>(isTopic(params.topic) ? params.topic : 'bug');
  const [text, setText] = useDraft(subject ? `${subject.type}:${subject.id}` : 'new');
  const [saving, setSaving] = useState(false);
  const send = useSendMessage();
  const hint = THREAD_TOPICS.find((t) => t.id === topic)!.hint;

  const onSend = async () => {
    if (!text.trim() || saving) return;
    setSaving(true);
    const thread = await send({ topic, subject, body: text }).catch(() => null);
    setSaving(false);
    if (!thread) {
      toast({ title: 'Could not save it', description: 'Try again in a moment.', variant: 'destructive' });
      return;
    }
    setText('');
    router.replace(`/(app)/messages/${thread}` as Href);
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      <ScreenHeader title="Message Incline" />
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={SCREEN_CONTENT} keyboardShouldPersistTaps="handled">
          <Section first>
            {subject ? (
              <View className="mb-4">
                <Caption>About</Caption>
                <Text className="font-medium" numberOfLines={2}>
                  {threadTitle({ topic, subject })}
                </Text>
              </View>
            ) : null}
            <View className="flex-row flex-wrap gap-2">
              {THREAD_TOPICS.map((t) => (
                <Chip key={t.id} label={t.label} selected={t.id === topic} onPress={() => setTopic(t.id)} />
              ))}
            </View>
          </Section>
          <Section>
            <Input
              value={text}
              onChangeText={setText}
              placeholder={hint}
              multiline
              textAlignVertical="top"
              maxLength={MESSAGE_MAX}
              className="h-40 py-3"
              accessibilityLabel={hint}
              autoFocus
            />
            <Caption className="mt-2">
              {topic === 'bug'
                ? 'Your app version and last sync go with it. Nothing you logged does.'
                : 'Only what you write is sent, and which screen you came from.'}
            </Caption>
          </Section>
          <Button onPress={() => void onSend()} disabled={!text.trim() || saving} loading={saving}>
            Send
          </Button>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
