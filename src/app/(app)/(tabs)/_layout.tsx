import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { Tabs, usePathname, useRouter, type Href } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAccessPaused, useFeature } from '@/lib/access';
import { resolveIconColor } from '@/lib/icon-color';
import { themeHex } from '@/lib/theme';
import { useAppColorScheme } from '@/lib/use-color-scheme';
import { useSettings } from '@/store/settings-store';
import { isAskContext, useAiEntry } from '@/store/ai-entry-store';
import { readyThread } from '@/ai/chat-runs';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { GlassTabBar, GLASS_BAR_HEIGHT, glassBarInset } from '@/components/layout/glass-tab-bar';
import { tabBarHidden } from '@/hooks/use-tab-bar-scroll';
import { ActiveSessionBar } from '@/components/workout/active-session-bar';
import { DiscardSessionDialog, LeftOpenDialog, ResumeSessionDialog } from '@/components/workout/discard-session-dialog';
import { useActiveSession } from '@/hooks/use-active-session';
import { useLeftOpen } from '@/hooks/use-left-open';
import { discardOpenWorkout } from '@/lib/discard-open-workout';
import { writeOrSay } from '@/lib/write-or-say';
import { useToast } from '@/components/ui/toast';
import { setCachedSession } from '@/lib/query-keys';
import { useActiveWorkout } from '@/store/active-workout-store';

// Once per JS launch. Component state reset whenever the tabs remount (e.g.
// router.replace home after discarding), and the still-cached session then
// re-triggered this prompt: discard asked twice.
let coldStartPrompted = false;
const openedAt = Date.now();
let pausedShown = false;

export default function TabsLayout() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session, loading, current, refetch, nextExercise } = useActiveSession();
  const clear = useActiveWorkout((s) => s.clear);
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);

  const scheme = useAppColorScheme();
  const accent = useSettings((s) => s.accentTheme);
  const setFrom = useAiEntry((s) => s.setFrom);
  const colors = themeHex(scheme, accent);
  // Selected tab = accent as text on a neutral bar, so the readable text tone.
  const tint = resolveIconColor('primary', scheme === 'dark', accent);
  const ask = useFeature('ai.ask');
  const android = Platform.OS === 'android';

  // Once per launch, and never over a workout in progress: say plainly that access is paused.
  const paused = useAccessPaused();
  useEffect(() => {
    if (!paused || pausedShown || loading || session) return;
    pausedShown = true;
    router.push('/access-paused' as Href);
  }, [paused, loading, session, router]);
  // When the glass bar tucks away on scroll, the session bar drops into its
  // slot (iOS docks its accessory the same way).
  const sessionDrop = useAnimatedStyle(() => ({ transform: [{ translateY: tabBarHidden.value * GLASS_BAR_HEIGHT }] }));

  // On cold start with an unfinished session, prompt to resume or discard. The app can also open
  // straight into a workout (widget, link): one begun since then needs no question.
  useEffect(() => {
    if (!current || coldStartPrompted) return;
    coldStartPrompted = true;
    if (session && session.startedAt < openedAt) setOpen(true);
  }, [current, session]);

  const resume = () => {
    setOpen(false);
    if (session) {
      // Warm the reopen cache so the push lands on content, not a spinner.
      setCachedSession(session);
      router.push(`/session/${session.id}`);
    }
  };
  // Hours without a set: ask, at launch, on coming back, or when the bar is tapped.
  const pathname = usePathname();
  // The stored id, not the query: that one rests while the workout itself is on screen.
  const activeLogId = useActiveWorkout((s) => s.activeLogId);
  const { leftOpen, checked, keep } = useLeftOpen(activeLogId, session);
  const leftOpenAt = leftOpen?.at ?? null;
  const [asked, setAsked] = useState<number | null>(null);
  const [askAgain, setAskAgain] = useState(false);
  const asking = leftOpenAt != null && (askAgain || asked !== leftOpenAt) && !discardOpen;
  const closeAsk = () => {
    setAsked(leftOpenAt);
    setAskAgain(false);
    setOpen(false);
  };
  const finishLeftOpen = () => {
    closeAsk();
    if (!leftOpen) return;
    const { id } = leftOpen.workout;
    useActiveWorkout.getState().askFinish(id);
    if (pathname === `/session/${id}`) return;
    if (session?.id === id) setCachedSession(session);
    router.push(`/session/${id}`);
  };
  const keepGoing = () => {
    closeAsk();
    keep();
    if (session && pathname !== `/session/${session.id}`) resume();
  };

  const handleDiscard = async () => {
    setDiscardOpen(false);
    const id = leftOpen?.workout.id ?? session?.id;
    if (id == null) return;
    if (!(await writeOrSay(toast, 'Could not discard workout', 'tabs.discard', () => discardOpenWorkout(id)))) return;
    clear();
    refetch();
    if (pathname === `/session/${id}`) router.replace('/(app)/(tabs)');
  };

  const sessionBar = session ? (
    <ActiveSessionBar
      logId={session.id}
      name={session.name}
      startedAt={session.startedAt}
      nextExercise={nextExercise}
      refetch={refetch}
      onDiscard={() => setDiscardOpen(true)}
      leftOpenAt={leftOpenAt}
      onLeftOpen={() => setAskAgain(true)}
    />
  ) : null;

  return (
    <>
      {android ? (
        /*
          Android: the glass tab bar (GlassTabBar) — the iOS 26 shape drawn in
          JS, AI as the round button beside it. `ask` is the iOS-only tab.
        */
        <Tabs
          screenOptions={{ headerShown: false }}
          screenListeners={({ route }) => ({
            focus: () => {
              if (isAskContext(route.name)) setFrom(route.name);
            },
          })}
          tabBar={(props) => <GlassTabBar {...props} onAi={() => {
            // An answer that finished while you were away opens straight to its thread.
            const ready = readyThread();
            router.push((ready ? `/(app)/chat/${ready}` : '/(app)/ai') as Href);
          }} />}>
          <Tabs.Screen name="index" options={{ title: 'Home' }} />
          <Tabs.Screen name="workouts" options={{ title: 'Workouts' }} />
          <Tabs.Screen name="progress" options={{ title: 'Progress' }} />
          <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
          <Tabs.Screen name="ask" options={{ href: null }} />
        </Tabs>
      ) : (
        /*
          iOS: the real UITabBar (liquid glass). AI is the separate search-role
          tab (its own pill on iOS 26.1+; `prominent` keeps it visible when the
          bar minimizes on iOS 27+). The session bar is the bottom accessory.
        */
        <NativeTabs
          tintColor={tint}
          iconColor={{ default: colors.mutedForeground, selected: tint }}
          minimizeBehavior="onScrollDown"
          screenListeners={({ route }) => ({
            focus: () => {
              if (isAskContext(route.name)) setFrom(route.name);
            },
          })}>
          <NativeTabs.Trigger name="index">
            <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} />
            <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>
          <NativeTabs.Trigger name="workouts">
            <NativeTabs.Trigger.Icon sf={{ default: 'dumbbell', selected: 'dumbbell.fill' }} />
            <NativeTabs.Trigger.Label>Workouts</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>
          <NativeTabs.Trigger name="progress">
            <NativeTabs.Trigger.Icon sf={{ default: 'chart.bar', selected: 'chart.bar.fill' }} />
            <NativeTabs.Trigger.Label>Progress</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>
          <NativeTabs.Trigger name="profile">
            <NativeTabs.Trigger.Icon sf={{ default: 'person', selected: 'person.fill' }} />
            <NativeTabs.Trigger.Label>Profile</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>
          <NativeTabs.Trigger name="ask" role="search" prominent hidden={!ask}>
            {/* Custom template image (tints like an SF Symbol): the bubble-spark AI mark. */}
            <NativeTabs.Trigger.Icon src={require('../../../../assets/images/tab-ai.png')} renderingMode="template" />
            <NativeTabs.Trigger.Label>Ask</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>

          {session ? (
            <NativeTabs.BottomAccessory>
              <SessionAccessory
                logId={session.id}
                name={session.name}
                startedAt={session.startedAt}
                nextExercise={nextExercise}
                refetch={refetch}
                onDiscard={() => setDiscardOpen(true)}
                leftOpenAt={leftOpenAt}
                onLeftOpen={() => setAskAgain(true)}
              />
            </NativeTabs.BottomAccessory>
          ) : null}
        </NativeTabs>
      )}

      {android && sessionBar ? (
        // Above the glass bar, where iOS puts the bottom accessory.
        <Animated.View
          pointerEvents="box-none"
          style={[{ position: 'absolute', left: 0, right: 0, bottom: glassBarInset(insets.bottom), zIndex: 50 }, sessionDrop]}>
          {sessionBar}
        </Animated.View>
      ) : null}

      <ResumeSessionDialog
        open={open && checked && leftOpenAt == null}
        onOpenChange={setOpen}
        onResume={resume}
      />

      <LeftOpenDialog
        leftOpen={leftOpen}
        open={asking}
        onOpenChange={(next) => {
          if (!next) closeAsk();
        }}
        onFinish={finishLeftOpen}
        onKeep={keepGoing}
        onDiscard={() => {
          closeAsk();
          setDiscardOpen(true);
        }}
      />

      <DiscardSessionDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        onConfirm={handleDiscard}
      />
    </>
  );
}

function SessionAccessory(props: Omit<Parameters<typeof ActiveSessionBar>[0], 'embedded' | 'compact'>) {
  const placement = NativeTabs.BottomAccessory.usePlacement();
  return <ActiveSessionBar {...props} embedded compact={placement === 'inline'} />;
}
