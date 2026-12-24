import { useLayoutEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FlashList } from '@shopify/flash-list';
import { useNavigation, useRouter, type Href } from 'expo-router';
import { CheckCheck, Trash2 } from 'lucide-react-native';

import { useAppAuth } from '@/auth/use-app-auth';
import { Chip } from '@/components/common/chip';
import { Icon } from '@/components/common/icon';
import { EmptyState, ErrorState } from '@/components/common/states';
import { Mascot } from '@/components/common/mascot';
import { ListSkeleton } from '@/components/common/skeleton';
import { Caption, Text } from '@/components/common/text';
import { Tappable } from '@/components/ui/tappable';
import { useToast } from '@/components/ui/toast';
import {
  filterInbox,
  inboxAge,
  inboxAppHref,
  inboxFilters,
  inboxGroupLabel,
  inboxDigest,
  inboxGroupOf,
  type InboxFilter,
  type InboxItem,
} from '@/contracts/inbox/items';
import { useInbox, useInboxActions } from '@/lib/inbox';
import { cn } from '@/lib/cn';
import { SCREEN_CONTENT } from '@/lib/layout';

/**
 * Inbox (docs/decisions/INBOX.md): AI limit notes, request updates and, later,
 * friends. Tap opens and marks read; the bin deletes with Undo; the header
 * marks everything read. Filters show only groups that have items.
 */
function InboxRow({ item, onOpen, onDelete }: { item: InboxItem; onOpen: () => void; onDelete: () => void }) {
  const unread = !item.read_at;
  return (
    <Tappable
      onPress={onOpen}
      pressedOpacity={0.6}
      accessibilityRole="button"
      accessibilityLabel={`${unread ? 'Unread. ' : ''}${item.title}. ${item.body}`}
      className="flex-row items-start gap-3 py-3">
      <View className={cn('mt-2 h-2 w-2 rounded-full', unread ? 'bg-primary' : 'bg-transparent')} />
      <View className="min-w-0 flex-1 gap-0.5">
        <View className="flex-row items-baseline justify-between gap-2">
          <Caption className="text-xs">{inboxGroupLabel(inboxGroupOf(item.kind))}</Caption>
          <Caption className="text-xs tabular-nums">{inboxAge(item.created_at)}</Caption>
        </View>
        <Text className={cn(unread ? 'font-semibold' : 'font-medium')} numberOfLines={2}>
          {item.title}
        </Text>
        {item.body ? (
          <Caption numberOfLines={3}>{item.body}</Caption>
        ) : null}
      </View>
      <Tappable
        onPress={onDelete}
        pressedOpacity={0.55}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={`Delete: ${item.title}`}
        className="h-9 w-9 items-center justify-center rounded-full">
        <Icon icon={Trash2} size={17} color="muted-foreground" />
      </Tappable>
    </Tappable>
  );
}

export default function InboxScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const { toast } = useToast();
  const { isSignedIn } = useAppAuth();
  const inbox = useInbox();
  const { markRead, remove, restore } = useInboxActions();
  const [filter, setFilter] = useState<InboxFilter>('all');

  const items = useMemo(() => inbox.data ?? [], [inbox.data]);
  const filters = useMemo(() => inboxFilters(items), [items]);
  const shown = useMemo(() => filterInbox(items, filter), [items, filter]);
  const unreadIds = useMemo(() => items.filter((i) => !i.read_at).map((i) => i.id), [items]);
  const digest = useMemo(() => inboxDigest(items), [items]);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: unreadIds.length
        ? () => (
            <Tappable
              onPress={() => void markRead(unreadIds)}
              pressedOpacity={0.55}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Mark all as read"
              className="h-10 w-10 items-center justify-center rounded-full">
              <Icon icon={CheckCheck} size={20} color="foreground" />
            </Tappable>
          )
        : undefined,
    });
  }, [navigation, unreadIds, markRead]);

  const open = (item: InboxItem) => {
    if (!item.read_at) void markRead([item.id]);
    const href = inboxAppHref(item);
    if (href) router.push(href as Href);
  };

  const del = async (item: InboxItem) => {
    const ok = await remove([item.id]);
    if (!ok) {
      toast({ title: "Couldn't delete. Check your connection.", variant: 'destructive' });
      return;
    }
    toast({
      title: 'Deleted',
      variant: 'default',
      action: { label: 'Undo', onPress: () => void restore([item.id]) },
    });
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={[]}>
      <FlashList
        data={shown}
        keyExtractor={(i) => i.id}
        renderItem={({ item }) => <InboxRow item={item} onOpen={() => open(item)} onDelete={() => void del(item)} />}
        ItemSeparatorComponent={() => <View className="h-px bg-hairline" />}
        contentContainerStyle={SCREEN_CONTENT}
        onRefresh={() => void inbox.refetch()}
        refreshing={inbox.isRefetching}
        ListHeaderComponent={
          items.length ? (
            <View className="mb-2 gap-3">
              {/* Tilt reads out what's new. Hidden when a filter is empty: that empty state has the face. */}
              {digest && shown.length ? (
                <View className="flex-row items-center gap-2">
                  <Mascot mood={digest.mood} size={20} gaze="right" act={digest.act} />
                  <Caption className="flex-1">{digest.line}</Caption>
                </View>
              ) : null}
              <View className="flex-row flex-wrap gap-2">
                {filters.map((f) => (
                  <Chip key={f.id} label={f.label} size="sm" selected={filter === f.id} onPress={() => setFilter(f.id)} />
                ))}
              </View>
            </View>
          ) : null
        }
        ListEmptyComponent={
          !isSignedIn ? (
            <EmptyState mood="idle" title="Sign in to see your inbox" description="Replies and notes about your account arrive here." />
          ) : inbox.isPending ? (
            <ListSkeleton count={4} />
          ) : inbox.isError ? (
            <ErrorState title="Could not load your inbox" description="Check your connection and try again." onRetry={() => void inbox.refetch()} />
          ) : filter !== 'all' && items.length ? (
            <EmptyState mood="idle" act="search" title="Nothing here" description="Try another filter." />
          ) : (
            <EmptyState mood="happy" title="All caught up" description="Replies and notes about your account arrive here." />
          )
        }
      />
    </SafeAreaView>
  );
}
