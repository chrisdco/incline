import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { MoreHorizontal } from 'lucide-react-native';

import { Composer, type ComposerBox } from '@/components/common/composer';
import { FeatureGate } from '@/components/common/feature-gate';
import { ListSkeleton } from '@/components/common/skeleton';
import { EmptyState, ErrorState } from '@/components/common/states';
import { Caption, Text } from '@/components/common/text';
import { ListRow } from '@/components/layout';
import { ScreenHeader } from '@/components/layout/screen-header';
import { CommentLine, CommentMenu, MissingLine, WaitingLine } from '@/components/social/comments';
import { NOTHING_CHANGED } from '@/components/social/follow-button';
import { IconButton } from '@/components/ui/icon-button';
import { Sheet } from '@/components/ui/sheet';
import { Tappable } from '@/components/ui/tappable';
import { useToast } from '@/components/ui/toast';
import { COMMENT_FIRST_HINT, COMMENT_MAX, commentsOffText, type Comment, type CommentRow } from '@/contracts/social/comments';
import { routeWorkoutId } from '@/contracts/social/people';
import { useKeyboardLift } from '@/hooks/use-keyboard-lift';
import { useCommentActions, useComments } from '@/lib/comments';
import { useDraft } from '@/lib/message-drafts';
import { useFriends } from '@/store/friends-store';

type Answering = Pick<Comment, 'id' | 'thread' | 'name'>;
function parseAnswering(saved: string): Answering | null {
  try {
    return saved ? (JSON.parse(saved) as Answering) : null;
  } catch {
    return null;
  }
}

/** Everything written under one workout. Opens over where you were, and from the inbox. */
export default function CommentsScreen() {
  return (
    <FeatureGate feature="social.feed" name="Friends">
      <CommentsPage />
    </FeatureGate>
  );
}

function CommentsPage() {
  const router = useRouter();
  const { toast } = useToast();
  const id = routeWorkoutId(useLocalSearchParams<{ id: string }>().id);
  const { query, page, rows } = useComments(id);
  const { write, turn } = useCommentActions(id);
  const [text, setText] = useDraft(`comment:${id}`);
  const wrote = useFriends((s) => s.wrote);
  // Kept with the text: a reply finished later still answers the same comment.
  const [to, setTo] = useDraft(`comment-to:${id}`);
  const [tapped, setTapped] = useState(false);
  const answering = text || tapped ? parseAnswering(to) : null;
  const [menu, setMenu] = useState<Comment | null>(null);
  const [settings, setSettings] = useState(false);
  const box = useRef<ComposerBox>(null);
  const list = useRef<FlashListRef<CommentRow>>(null);
  const lift = useKeyboardLift(useSafeAreaInsets().bottom);
  const open = page?.open === true;
  // Never read here and offline: writing still works, it waits.
  const writable = open || (id != null && page === undefined && query.isError);

  const reply = (c: Comment) => {
    setTo(JSON.stringify({ id: c.id, thread: c.thread, name: c.mine ? 'yourself' : c.name } satisfies Answering));
    setTapped(true);
    box.current?.focus();
    // Once the keyboard has taken its room, what I answer is still in sight.
    const row = rows.find((r) => r.id === c.id);
    if (row) setTimeout(() => void list.current?.scrollToItem({ item: row, animated: true, viewPosition: 0.5 }), 350);
  };
  const noReply = () => {
    setTo('');
    setTapped(false);
  };
  const onSend = () => {
    if (!text.trim()) return;
    write(text, answering);
    setText('');
    // An answer appears where it belongs; a new one at the end.
    if (!answering) setTimeout(() => list.current?.scrollToEnd({ animated: true }), 100);
    noReply();
  };
  const toggle = () => {
    setSettings(false);
    void turn(!open).then((ok) => {
      if (!ok) toast(NOTHING_CHANGED);
    });
  };

  return (
    <SafeAreaView className="flex-1 bg-background" onLayout={lift.onLayout}>
      <ScreenHeader
        title="Comments"
        subtitle={page ? (page.mine ? page.workout : `${page.workout} by ${page.person}`) : undefined}
        right={page?.mine && !page.allOff ? <IconButton icon={MoreHorizontal} accessibilityLabel="Comment settings" onPress={() => setSettings(true)} /> : null}
      />
      <KeyboardAvoidingView className="flex-1 overflow-hidden" behavior="padding" enabled={Platform.OS === 'ios'}>
        <Animated.View className="flex-1" style={lift.room}>
          <View className="flex-1">
          <FlashList
            ref={list}
            data={rows}
            keyExtractor={(r) => r.id}
            getItemType={(r) => r.kind}
            renderItem={({ item: r }) =>
              r.kind === 'missing' ? (
                <MissingLine />
              ) : r.kind === 'waiting' ? (
                <WaitingLine comment={r.item} reply={r.reply} />
              ) : (
                <CommentLine comment={r.item} reply={r.reply} onReply={() => reply(r.item)} onMore={() => setMenu(r.item)} />
              )
            }
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 12 }}
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
            keyboardShouldPersistTaps="handled"
            onRefresh={() => void query.refetch()}
            refreshing={query.isRefetching}
            ListHeaderComponent={
              page && !open ? (
                <Caption className="py-3">{commentsOffText(page)}</Caption>
              ) : query.isError && rows.length ? (
                <Tappable onPress={() => void query.refetch()} pressedOpacity={0.6} accessibilityRole="button" className="min-h-11 flex-row flex-wrap items-center gap-x-2">
                  <Caption>Couldn’t load the latest.</Caption>
                  <Caption className="font-medium text-primary-text">Try again</Caption>
                </Tappable>
              ) : null
            }
            ListEmptyComponent={
              open ? (
                <Caption className="py-3">None yet.</Caption>
              ) : page ? null : id && query.isPending ? (
                <ListSkeleton count={3} />
              ) : query.isError ? (
                <ErrorState title="Couldn’t load the comments" description="Check your connection and try again." onRetry={() => void query.refetch()} />
              ) : (
                <EmptyState mood="idle" title="No comments here" description="The workout isn’t online yet, was deleted, or isn’t shared with you any more." actionLabel="Go back" onAction={() => router.back()} />
              )
            }
          />
          </View>
          {writable ? (
            <Composer
              ref={box}
              value={text}
              onChange={setText}
              onSend={onSend}
              placeholder="Add a comment"
              max={COMMENT_MAX}
              above={
                answering ? (
                  <View className="flex-row items-center justify-between pb-1">
                    <Caption className="min-w-0 shrink" numberOfLines={1}>
                      Replying to {answering.name}
                    </Caption>
                    <Tappable onPress={noReply} pressedOpacity={0.6} hitSlop={8} accessibilityRole="button" accessibilityLabel="Cancel reply" className="h-9 justify-center pl-3">
                      <Text className="text-xs font-medium text-foreground">Cancel</Text>
                    </Tappable>
                  </View>
                ) : wrote ? null : (
                  <Caption className="pb-2 text-xs">{COMMENT_FIRST_HINT}</Caption>
                )
              }
            />
          ) : null}
        </Animated.View>
      </KeyboardAvoidingView>
      {id ? <CommentMenu workout={id} comment={menu} mineBelow={page?.mine === true} onClose={() => setMenu(null)}
          // The sheet is a window of its own: the keyboard only comes once it has gone.
          onReply={(c) => setTimeout(() => reply(c), 300)}
        /> : null}
      <Sheet open={settings} onOpenChange={setSettings} title="Comments">
        <View className="pb-4">
          <ListRow
            title={open ? 'Turn off for this workout' : 'Turn on for this workout'}
            subtitle={open ? 'What was written is hidden, not deleted.' : 'What was written before shows again.'}
            onPress={toggle}
          />
        </View>
      </Sheet>
    </SafeAreaView>
  );
}
