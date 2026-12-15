import { useEffect, useState, type ComponentProps } from 'react';
import { View } from 'react-native';
import type { Tabs } from 'expo-router';
import { ChartColumn, Dumbbell, House, User, type LucideIcon } from 'lucide-react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { askActivityOf, useChatRuns } from '@/ai/chat-runs';
import { AskButtonFace, askButtonLabel } from '@/components/ai/ask-button-face';
import { AskNoteCard } from '@/components/ai/ask-note-card';
import { ChartColumnFilled, DumbbellFilled, HomeFilled, UserFilled } from '@/components/layout/tab-icons';
import { Icon } from '@/components/common/icon';
import { Text } from '@/components/common/text';
import { Tappable } from '@/components/ui/tappable';
import { useHaptics } from '@/hooks/use-haptics';
import { showTabBar, tabBarHidden } from '@/hooks/use-tab-bar-scroll';
import { useFeature } from '@/lib/access';
import { cn } from '@/lib/cn';
import { motionDuration } from '@/styles/motion';

/**
 * Android tab bar in the iOS 26 shape (iOS itself keeps the real UITabBar):
 * a floating capsule over the content, a soft highlight that slides to the
 * selected tab, and the AI entry as its own round button beside it, where
 * iOS puts the search-role tab.
 *
 * "Glass" is a solid raised surface with a hairline edge, not a live blur:
 * blurring a scrolling list every frame costs more than it looks worth on
 * mid-range Android. Keep it opaque: a translucent fill under an elevation
 * shadow renders washed out on Android (the content bleeds through at ~50%).
 */

export const GLASS_BAR_HEIGHT = 64;
/** Gap between the capsule and the gesture/nav inset. */
export const GLASS_BAR_GAP = 8;

/** Derived from Expo Router so a tab-bar prop change fails here, not at the call site. */
type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

/** Outline when idle, filled when selected (iOS does the same with SF `.fill`). */
const TABS: Record<string, { label: string; icon: LucideIcon; selected: LucideIcon }> = {
  index: { label: 'Home', icon: House, selected: HomeFilled },
  workouts: { label: 'Workouts', icon: Dumbbell, selected: DumbbellFilled },
  progress: { label: 'Progress', icon: ChartColumn, selected: ChartColumnFilled },
  profile: { label: 'Profile', icon: User, selected: UserFilled },
};
/** Capsule inner padding; the highlight sits inside it. */
const PAD = 6;
const SLIDE = { duration: motionDuration.state, easing: Easing.out(Easing.cubic) } as const;

/** Space a tab screen leaves at the bottom so its last row clears the bar. */
export function glassBarInset(bottomInset: number): number {
  return GLASS_BAR_HEIGHT + GLASS_BAR_GAP + bottomInset;
}

export function GlassTabBar({ state, descriptors, emitter, navigateToTab, onAi }: BottomTabBarProps & { onAi: () => void }) {
  const insets = useSafeAreaInsets();
  const askActivity = useChatRuns(askActivityOf);
  const ask = useFeature('ai.ask');
  const { selection } = useHaptics();
  const routes = state.routes.filter((r) => r.name in TABS);
  const focusedKey = state.routes[state.index]?.key;
  const index = Math.max(0, routes.findIndex((r) => r.key === focusedKey));

  const [width, setWidth] = useState(0);
  const slot = width > 0 ? (width - PAD * 2) / routes.length : 0;
  const x = useSharedValue(0);
  useEffect(() => {
    x.value = withTiming(index * slot, SLIDE);
  }, [index, slot, x]);
  const highlight = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  // Hide-on-scroll (use-tab-bar-scroll): slide fully below the screen edge.
  // A tab switch always brings it back.
  useEffect(() => {
    showTabBar();
  }, [index]);
  const offscreen = GLASS_BAR_HEIGHT + GLASS_BAR_GAP + insets.bottom + 16;
  const slide = useAnimatedStyle(() => ({
    transform: [{ translateY: tabBarHidden.value * offscreen }],
    opacity: 1 - tabBarHidden.value * 0.4,
  }));

  return (
    <>
    <Animated.View
      pointerEvents="box-none"
      style={[{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + GLASS_BAR_GAP }, slide]}
      className="flex-row items-center gap-2 px-4">
      <View
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={{ height: GLASS_BAR_HEIGHT, borderRadius: GLASS_BAR_HEIGHT / 2, padding: PAD }}
        className="flex-1 flex-row border border-divider bg-surface2 shadow-lg">
        {slot > 0 ? (
          <Animated.View
            pointerEvents="none"
            style={[
              { position: 'absolute', top: PAD, left: PAD, width: slot, bottom: PAD, borderRadius: (GLASS_BAR_HEIGHT - PAD * 2) / 2 },
              highlight,
            ]}
            className="bg-foreground/10"
          />
        ) : null}
        {routes.map((route) => {
          const tab = TABS[route.name];
          const focused = route.key === focusedKey;
          const { options } = descriptors[route.key];
          const onPress = () => {
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (focused || event.defaultPrevented) return;
            selection();
            navigateToTab(route.key);
          };
          return (
            <Tappable
              key={route.key}
              onPress={onPress}
              onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
              pressedOpacity={0.7}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={options.tabBarAccessibilityLabel ?? tab.label}
              className="flex-1 items-center justify-center gap-0.5">
              <Icon icon={focused ? tab.selected : tab.icon} size={22} color={focused ? 'primary' : 'muted-foreground'} strokeWidth={2} />
              {/* Same weight on and off, so labels don't shift width as you switch (ASK-UI.md "Tab labels"). */}
              <Text numberOfLines={1} className={cn('text-2xs font-medium', focused ? 'text-primary-text' : 'text-muted-foreground')}>
                {tab.label}
              </Text>
            </Tappable>
          );
        })}
      </View>

      {ask ? <Tappable
        onPress={() => {
          selection();
          onAi();
        }}
        pressedOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={askButtonLabel(askActivity)}
        style={{ width: GLASS_BAR_HEIGHT, height: GLASS_BAR_HEIGHT, borderRadius: GLASS_BAR_HEIGHT / 2 }}
        className="items-center justify-center border border-divider bg-surface2 shadow-lg">
        <AskButtonFace />
      </Tappable> : null}
    </Animated.View>

    {/* Today's Ask note grows out of the button, on Home only. Outside the
        sliding bar so it can take the bar's slot when the bar tucks away. */}
    {ask ? <AskNoteCard
      docked={insets.bottom + GLASS_BAR_GAP + GLASS_BAR_HEIGHT + 10}
      floor={insets.bottom + GLASS_BAR_GAP}
      visible={state.routes[state.index]?.name === 'index'}
    /> : null}
    </>
  );
}
