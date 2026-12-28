import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FlashList } from '@shopify/flash-list';
import { useRouter, type Href } from 'expo-router';
import { SquarePen } from 'lucide-react-native';

import { ListSkeleton } from '@/components/common/skeleton';
import { EmptyState, ErrorState } from '@/components/common/states';
import { Caption, Text } from '@/components/common/text';
import { ScreenHeader } from '@/components/layout/screen-header';
import { IconButton } from '@/components/ui/icon-button';
import { Tappable } from '@/components/ui/tappable';
import { inboxAge } from '@/contracts/inbox/items';
import { threadStatusText, threadTitle } from '@/contracts/people/threads';
import { SCREEN_CONTENT } from '@/lib/layout';
import { useThreads } from '@/lib/messages';
import type { ThreadRow } from '@/lib/messages-merge';

function Row({ thread, onPress }: { thread: ThreadRow; onPress: () => void }) {
  const status = thread.waiting ? 'Not sent yet' : threadStatusText(thread.status);
  const replied = !thread.waiting && thread.status === 'answered';
  return (
    <Tappable
      onPress={onPress}
      pressedOpacity={0.6}
      accessibilityRole="button"
      accessibilityLabel={`${threadTitle(thread)}. ${status}`}
      className="flex-row items-center justify-between gap-3 py-3">
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className="font-medium" numberOfLines={1}>
          {threadTitle(thread)}
        </Text>
        <Caption className={replied ? 'text-primary-text' : undefined}>{status}</Caption>
      </View>
      <Caption className="text-xs tabular-nums">{inboxAge(new Date(thread.at).toISOString())}</Caption>
    </Tappable>
  );
}

/** Your conversations with Incline, including ones still waiting for a connection. */
export default function MessagesScreen() {
  const router = useRouter();
  const { threads, loading, failed, refreshing, refetch } = useThreads();
  const write = () => router.push('/(app)/feedback' as Href);
  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <ScreenHeader title="Messages" right={<IconButton icon={SquarePen} size={20} accessibilityLabel="New message" onPress={write} />} />
      <FlashList
        data={threads}
        keyExtractor={(t) => t.id}
        renderItem={({ item }) => <Row thread={item} onPress={() => router.push(`/(app)/messages/${item.id}` as Href)} />}
        ItemSeparatorComponent={() => <View className="h-px bg-hairline" />}
        contentContainerStyle={SCREEN_CONTENT}
        onRefresh={() => void refetch()}
        refreshing={refreshing}
        ListEmptyComponent={
          loading ? (
            <ListSkeleton count={4} />
          ) : failed ? (
            <ErrorState title="Could not load your messages" description="Check your connection and try again." onRetry={() => void refetch()} />
          ) : (
            <EmptyState
              mood="idle"
              title="No messages yet"
              description="Report a problem, share an idea or ask a question. Replies arrive here and in your inbox."
              actionLabel="Write a message"
              onAction={write}
            />
          )
        }
      />
    </SafeAreaView>
  );
}
