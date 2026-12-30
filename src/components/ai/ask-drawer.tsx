import { useEffect, useState, type ReactNode } from 'react';
import type { Href } from 'expo-router';
import { useRouter } from 'expo-router';
import { Alert, BackHandler, Pressable, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BarChart3, Bell, CalendarRange, Gauge, Plus, Scale, Search, SlidersHorizontal, type LucideIcon } from 'lucide-react-native';
import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { Icon, type IconTint } from '@/components/common/icon';
import { Body, Caption, Text } from '@/components/common/text';
import { Tappable } from '@/components/ui/tappable';
import { deleteChatThread } from '@/db/queries/chat';
import { useFeature } from '@/lib/access';
import { chatSearchQuery, chatThreadsQuery } from '@/lib/query-keys';
import { useInbox } from '@/lib/inbox';
import { useAiEntry, type AskContext } from '@/store/ai-entry-store';
import { motionDuration } from '@/styles/motion';
import { PLACEHOLDER_HEX } from '@/styles/tokens';
import { useThemeHex } from '@/lib/theme';

type Tool = { title: string; href: Href; icon: LucideIcon };

const PLAN: Tool = { title: 'Build a plan', href: '/(app)/plan-builder' as Href, icon: CalendarRange };
const ADJUST: Tool = { title: 'Adjust my program', href: '/(app)/program-adjust' as Href, icon: SlidersHorizontal };
const DELOAD: Tool = { title: 'Deload check', href: '/(app)/deload' as Href, icon: Gauge };
const BALANCE: Tool = { title: 'Muscle balance', href: '/(app)/muscle-distribution' as Href, icon: Scale };
const REPORTS: Tool = { title: 'Week and month reports', href: '/(app)/report/week' as Href, icon: BarChart3 };

/** Tools lead with the screen Ask was opened from. */
const TOOLS: Record<AskContext, Tool[]> = {
  index: [PLAN, ADJUST, DELOAD, REPORTS],
  workouts: [ADJUST, PLAN, DELOAD, BALANCE],
  progress: [BALANCE, REPORTS, PLAN, DELOAD],
  profile: [REPORTS, PLAN, ADJUST, DELOAD],
};

/** Recents shown before "View all". */
const RECENT = 6;
const EASE = Easing.out(Easing.cubic);
/** A release past this share of the panel, or a flick, finishes the open or close. */
const SETTLE_SHARE = 0.4;
const FLICK_VELOCITY = 600;
/** Android's back gesture owns the screen edge; opening by swipe starts inside it. */
const EDGE_GUARD = 24;
/** The screen behind slides this far as the panel opens (Claude/ChatGPT feel, no bounce). */
const CONTENT_SHIFT = 36;
const SCRIM_OPACITY = 0.4;

function confirmDelete(uuid: string, title: string) {
  Alert.alert('Delete chat?', `"${title}" will be removed from this device.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => void deleteChatThread(uuid) },
  ]);
}

function GroupLabel({ children }: { children: string }) {
  return <Caption className="mb-1 mt-6 px-3">{children}</Caption>;
}

function Row({
  label,
  icon,
  onPress,
  onLongPress,
  hint,
}: {
  label: string;
  icon?: LucideIcon;
  onPress: () => void;
  onLongPress?: () => void;
  hint?: string;
}) {
  return (
    <Tappable
      onPress={onPress}
      onLongPress={onLongPress}
      pressedOpacity={0.55}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      className="flex-row items-center gap-3 rounded-xl px-3 py-2.5">
      {icon ? <Icon icon={icon} size={18} color="foreground" /> : null}
      <Body numberOfLines={1} className="flex-1 font-medium">
        {label}
      </Body>
    </Tappable>
  );
}

/**
 * Ask's drawer (ASK-UI.md): search, Tools, Recents, then inbox, privacy and
 * settings, with New chat floating bottom-right (Claude's layout). Search
 * matches titles and what was said in the chat. Long-press a chat to delete it.
 *
 * A drawer layout, not a Modal: it wraps the Ask screen, and one progress
 * value (0 closed, 1 open) drives the panel, the scrim and a small shift of
 * the screen behind, so a drag and the ☰ button move the same thing and
 * nothing is left over when it closes. Opens from ☰ or a swipe right anywhere
 * except the left edge (Android's back gesture); vertical scrolling wins.
 * Closes by swiping left, tapping the scrim, or back. Timing only, no springs.
 */
export function AskDrawer({
  open,
  onOpenChange,
  onNewChat,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNewChat: () => void;
  children: ReactNode;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const panelW = Math.min(width * 0.8, 384);
  const from = useAiEntry((s) => s.from);
  const plans = useFeature('ai.plans');
  const { data: threads = [] } = useQuery(chatThreadsQuery);
  const { unread } = useInbox({ enabled: open });
  const [query, setQuery] = useState('');
  const [all, setAll] = useState(false);
  const bg = useThemeHex().background;
  const q = query.trim().toLowerCase();
  // Titles match as you type; message text joins from SQLite once 2+ characters are in.
  const { data: hits = [] } = useQuery({ ...chatSearchQuery(q), placeholderData: keepPreviousData });
  const hitSet = new Set(q ? hits : []);
  const matches = q ? threads.filter((t) => (t.title || 'Chat').toLowerCase().includes(q) || hitSet.has(t.uuid)) : threads;
  const shown = q || all ? matches : matches.slice(0, RECENT);
  const close = () => onOpenChange(false);
  const go = (href: Href) => {
    close();
    router.push(href);
  };

  const progress = useSharedValue(0);
  // ☰, back and taps change `open`; the drag paths below animate themselves and then report.
  useEffect(() => {
    progress.set(withTiming(open ? 1 : 0, { duration: open ? motionDuration.enter : motionDuration.exit, easing: EASE }));
  }, [open, progress]);

  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onOpenChange(false);
      return true;
    });
    return () => sub.remove();
  }, [open, onOpenChange]);

  const settle = (to: 0 | 1) => {
    'worklet';
    progress.set(withTiming(to, { duration: to ? motionDuration.enter : motionDuration.exit, easing: EASE }));
    scheduleOnRN(onOpenChange, to === 1);
  };

  const openSwipe = usePanGesture({
    enabled: !open,
    activeOffsetX: 12,
    failOffsetY: [-16, 16],
    hitSlop: { left: -EDGE_GUARD },
    onUpdate: (e) => {
      'worklet';
      progress.set(Math.min(1, Math.max(0, e.translationX / panelW)));
    },
    onDeactivate: (e) => {
      'worklet';
      settle(progress.get() > SETTLE_SHARE || e.velocityX > FLICK_VELOCITY ? 1 : 0);
    },
  });

  const closeSwipe = usePanGesture({
    enabled: open,
    activeOffsetX: -12,
    failOffsetY: [-16, 16],
    onUpdate: (e) => {
      'worklet';
      progress.set(Math.min(1, Math.max(0, 1 + e.translationX / panelW)));
    },
    onDeactivate: (e) => {
      'worklet';
      settle(progress.get() < 1 - SETTLE_SHARE || e.velocityX < -FLICK_VELOCITY ? 0 : 1);
    },
  });

  const contentStyle = useAnimatedStyle(() => ({ transform: [{ translateX: progress.get() * CONTENT_SHIFT }] }));
  const scrimStyle = useAnimatedStyle(() => ({ opacity: progress.get() * SCRIM_OPACITY }));
  const panelStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(progress.get(), [0, 1], [-panelW, 0]) }],
    // Fully off screen when closed: no shadow or edge left behind.
    opacity: progress.get() > 0 ? 1 : 0,
  }));

  return (
    <View className="flex-1">
      <GestureDetector gesture={openSwipe}>
        <Animated.View className="flex-1" style={contentStyle} importantForAccessibility={open ? 'no-hide-descendants' : 'auto'}>
          {children}
        </Animated.View>
      </GestureDetector>

      <GestureDetector gesture={closeSwipe}>
        <View className="absolute inset-0" pointerEvents={open ? 'auto' : 'none'}>
          <Animated.View className="absolute inset-0 bg-black" style={scrimStyle}>
            <Pressable className="flex-1" onPress={close} accessibilityRole="button" accessibilityLabel="Close menu" />
          </Animated.View>
          <Animated.View
            accessibilityViewIsModal
            className="absolute bottom-0 left-0 top-0 bg-background"
            style={[{ width: panelW, paddingTop: insets.top + 12 }, panelStyle]}>
          <View className="mx-4 h-11 flex-row items-center gap-2 rounded-full border border-input bg-surface1 px-4">
            <Icon icon={Search} size={16} color="muted-foreground" />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search chats"
              placeholderTextColor={PLACEHOLDER_HEX}
              accessibilityLabel="Search chats"
              className="flex-1 text-base text-foreground"
              returnKeyType="search"
            />
          </View>

          <ScrollView contentContainerStyle={{ paddingHorizontal: 4, paddingBottom: insets.bottom + 88 }} keyboardShouldPersistTaps="handled">
            {q ? null : (
              <>
                <GroupLabel>Tools</GroupLabel>
                {TOOLS[from].filter((t) => plans || t !== PLAN).map((t) => (
                  <Row key={t.title} label={t.title} icon={t.icon} onPress={() => go(t.href)} />
                ))}
              </>
            )}

            <GroupLabel>{q ? 'Matching chats' : 'Recents'}</GroupLabel>
            {shown.length ? (
              shown.map((t) => (
                <Row
                  key={t.uuid}
                  label={t.title || 'Chat'}
                  onPress={() => go(`/(app)/chat/${t.uuid}` as Href)}
                  onLongPress={() => confirmDelete(t.uuid, t.title || 'Chat')}
                  hint="Long press to delete"
                />
              ))
            ) : (
              <Caption className="px-3 py-2">{q ? 'No chats match.' : 'Your chats stay on this device.'}</Caption>
            )}
            {!q && !all && matches.length > RECENT ? (
              <Tappable onPress={() => setAll(true)} pressedOpacity={0.55} accessibilityRole="button" className="px-3 py-2">
                <Text className="text-sm font-medium text-muted-foreground">View all ›</Text>
              </Tappable>
            ) : null}

            <View className="mx-3 mt-5 h-px bg-hairline" />
            <View className="mt-3">
              <Tappable onPress={() => go('/(app)/inbox' as Href)} pressedOpacity={0.55} accessibilityRole="button" className="flex-row items-center gap-2 px-3 py-2">
                <Icon icon={Bell} size={16} color="muted-foreground" />
                <Body className="flex-1 text-muted-foreground">Inbox</Body>
                {unread ? <Caption className="tabular-nums text-primary">{`${unread} new`}</Caption> : null}
              </Tappable>
              <Tappable onPress={() => go('/(app)/ai-data-use' as Href)} pressedOpacity={0.55} accessibilityRole="button" className="px-3 py-2">
                <Body className="text-muted-foreground">AI data use</Body>
              </Tappable>
              <Tappable onPress={() => go('/(app)/ai-settings' as Href)} pressedOpacity={0.55} accessibilityRole="button" className="px-3 py-2">
                <Body className="text-muted-foreground">AI settings</Body>
              </Tappable>
            </View>
          </ScrollView>

          <View className="absolute right-4" style={{ bottom: insets.bottom + 16 }}>
            <Tappable
              onPress={() => {
                close();
                onNewChat();
              }}
              pressedOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="New chat"
              className="h-11 flex-row items-center gap-1.5 rounded-full bg-foreground px-4">
              <Icon icon={Plus} size={16} color={bg as IconTint} />
              <Text className="text-sm font-semibold text-background">New chat</Text>
            </Tappable>
          </View>
          </Animated.View>
        </View>
      </GestureDetector>
    </View>
  );
}
