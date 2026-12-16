import { KeyboardAvoidingView, Platform, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { FlashList } from '@shopify/flash-list';
import { useLocalSearchParams } from 'expo-router';
import { ArrowUp } from 'lucide-react-native';

import { useAppAuth } from '@/auth/use-app-auth';
import { ListSkeleton } from '@/components/common/skeleton';
import { EmptyState, ErrorState } from '@/components/common/states';
import { Caption, Text } from '@/components/common/text';
import { ScreenHeader } from '@/components/layout/screen-header';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { MESSAGE_MAX, threadTitle } from '@/contracts/people/threads';
import { useKeyboardLift } from '@/hooks/use-keyboard-lift';
import { cn } from '@/lib/cn';
import { useDraft } from '@/lib/message-drafts';
import { useSendMessage, useThread } from '@/lib/messages';
import type { MessageRow } from '@/lib/messages-merge';

function when(at: number): string {
  const d = new Date(at);
  const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}, ${time}`;
}

function Bubble({ message, signedIn }: { message: MessageRow; signedIn: boolean }) {
  const { mine, body, at, waiting } = message;
  const note = waiting ? (signedIn ? 'Not sent yet. It goes when you are online.' : 'Not sent yet. It goes when you sign in.') : when(at);
  return (
    <View
      accessible
      accessibilityLabel={`${mine ? 'You' : 'Incline'}: ${body}. ${note}`}
      className={cn('max-w-[85%] pb-3', mine ? 'self-end items-end' : 'self-start items-start')}>
      <View className={cn('rounded-2xl px-3.5 py-2.5', mine ? 'bg-muted' : 'border border-hairline bg-surface1')}>
        <Text selectable>{body}</Text>
      </View>
      <Caption className="mt-1 px-1 text-xs">{note}</Caption>
    </View>
  );
}

/** One conversation with Incline. Text only; a reply also lands in the inbox. */
export default function ThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { isSignedIn } = useAppAuth();
  const { toast } = useToast();
  const { about, messages, loading, failed, refreshing, refetch } = useThread(id);
  const [text, setText] = useDraft(id);
  const send = useSendMessage();
  // Android: the list and the composer rise together, so the newest message stays in view.
  const lift = useKeyboardLift(useSafeAreaInsets().bottom);

  const onSend = () => {
    const body = text;
    if (!body.trim()) return;
    setText('');
    void send({ threadId: id, topic: about?.topic, subject: about?.subject, body }).catch(() => {
      setText(body);
      toast({ title: 'Could not save it', description: 'Try again in a moment.', variant: 'destructive' });
    });
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']} onLayout={lift.onLayout}>
      <ScreenHeader title="Incline" subtitle={about ? threadTitle(about) : undefined} />
      <KeyboardAvoidingView className="flex-1 overflow-hidden" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Animated.View className="flex-1" style={lift.style}>
          <FlashList
            data={messages}
            keyExtractor={(m) => m.id}
            renderItem={({ item }) => <Bubble message={item} signedIn={isSignedIn} />}
            contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12 }}
            maintainVisibleContentPosition={{ startRenderingFromBottom: true, autoscrollToBottomThreshold: 0.2 }}
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
            keyboardShouldPersistTaps="handled"
            onRefresh={() => void refetch()}
            refreshing={refreshing}
            ListEmptyComponent={
              loading ? (
                <ListSkeleton count={3} />
              ) : failed ? (
                <ErrorState onRetry={() => void refetch()} />
              ) : (
                <EmptyState mood="idle" title="This conversation isn't here" description="It may belong to another account." />
              )
            }
          />
          {messages.length ? (
            <View className="flex-row items-end gap-2 px-4 pb-2 pt-2">
              <Input
                value={text}
                onChangeText={setText}
                placeholder="Message"
                accessibilityLabel="Message"
                multiline
                maxLength={MESSAGE_MAX}
                className="h-auto max-h-32 min-h-12 flex-1 py-3"
              />
              <IconButton
                icon={ArrowUp}
                size={20}
                color={text.trim() ? 'primary-foreground' : 'muted-foreground'}
                accessibilityLabel="Send"
                disabled={!text.trim()}
                onPress={onSend}
                className={cn('h-12 w-12', text.trim() ? 'bg-primary' : 'bg-muted')}
              />
            </View>
          ) : null}
        </Animated.View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
