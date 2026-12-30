import '@/global.css';

import { track } from '@/lib/telemetry/track';
import { setTelemetryScreen } from '@/lib/telemetry/events';
import { useEffect } from 'react';
import { AppState, Platform, Text as RNText, View } from 'react-native';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import * as SystemUI from 'expo-system-ui';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, router, usePathname } from 'expo-router';
import { NavigationBar } from 'expo-navigation-bar';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomSheetModalProvider } from '@expo/ui/community/bottom-sheet';
import { ClerkProvider } from '@clerk/expo';
import { QueryClientProvider } from '@tanstack/react-query';
import {
  Geist_400Regular,
  Geist_500Medium,
  Geist_600SemiBold,
  Geist_700Bold,
} from '@expo-google-fonts/geist';

import { cn } from '@/lib/cn';
import { queryClient } from '@/lib/query-client';
import { themeHex } from '@/lib/theme';
import { CLERK_KEY_PROBLEM, CLERK_PUBLISHABLE_KEY, isDevAuthBypassEnabled } from '@/lib/env';
import { secureTokenCache } from '@/auth/secure-store';
import { ToastProvider } from '@/components/ui/toast';
import { UpdateBootstrap } from '@/features/updates';
import { initMonitoring, withMonitoring } from '@/lib/monitoring';
import { ErrorBoundary } from '@/components/common/error-boundary';
import { resetUserData } from '@/db/reset';
import { useDatabaseState } from '@/hooks/use-database';
import { DatabaseErrorScreen } from '@/components/common/database-error-screen';
import { useNotificationRouting } from '@/hooks/use-notification-routing';
import { useMonthlyRecapSync } from '@/hooks/use-monthly-recap-sync';
import { useNudgeSync } from '@/hooks/use-nudge-sync';
import { useCatalogPrefetch } from '@/hooks/use-catalog-prefetch';
import { useWeeklyDigestSync } from '@/hooks/use-weekly-digest-sync';
import { useDayClock } from '@/hooks/use-day-clock';
import { useWidgetRefresh } from '@/hooks/use-widget-refresh';
import { useRestAlertsGate } from '@/hooks/use-rest-alerts-gate';
import { usePushSync } from '@/hooks/use-push-sync';
import { useHealthWrite } from '@/hooks/use-health-write';
import { useWorkoutReminderSync } from '@/hooks/use-workout-reminder-sync';
import { usePlanReminderSync } from '@/hooks/use-plan-reminder-sync';
import { useAppColorScheme, useSyncNativeColorScheme } from '@/lib/use-color-scheme';
import { useSettings } from '@/store/settings-store';
import { Image } from 'expo-image';
import { clearLegacyGifCacheOnce, sweepShareTemp } from '@/lib/cache-sweep';
import { armSplashSafety, releaseSplash, SPLASH_DIRECT_MS, SPLASH_SAFETY_MS } from '@/lib/splash';
import { SplashMorph } from '@/components/brand/splash-morph';
import { stackHeader } from '@/components/layout/screen-header';

SplashScreen.preventAutoHideAsync();

/** Module-level so the dynamic import stays out of compiled components. */
function refreshAiFlagsLazily(): void {
  void Promise.all([import('@/ai/flags'), import('@/lib/env')])
    .then(([{ refreshAiFlags }, env]) =>
      refreshAiFlags({ supabaseUrl: env.SUPABASE_URL ?? '', anonKey: env.SUPABASE_ANON_KEY ?? '' }),
    )
    .catch(() => undefined);
}

function NotificationBootstrap() {
  useNotificationRouting();
  usePushSync();
  useRestAlertsGate();
  useWorkoutReminderSync();
  usePlanReminderSync();
  useWeeklyDigestSync();
  useMonthlyRecapSync();
  useNudgeSync();
  useCatalogPrefetch();
  return null;
}

function WidgetBootstrap() {
  useWidgetRefresh();
  useDayClock();
  return null;
}

function HealthBootstrap() {
  useHealthWrite();
  return null;
}

/**
 * Error-boundary escape hatch: the one reset path, staying signed in (owner
 * kept), so the remounted gate re-pulls the backed-up data.
 */
function resetLocalDataForRecovery(): Promise<void> {
  return resetUserData({ keepDeviceSettings: true });
}

/** After a reset, the gate re-binds, re-pulls and routes (onboarding or tabs). */
function routeThroughGate(): void {
  try {
    router.replace('/');
  } catch (err) {
    console.warn('[layout] could not route to gate after reset', err);
  }
}

const RUNTIME_FONTS = {
  Geist: Geist_400Regular,
  'Geist-Medium': Geist_500Medium,
  'Geist-SemiBold': Geist_600SemiBold,
  'Geist-Bold': Geist_700Bold,
  // Geist Serif (Vercel, OFL; npm geist 1.9.2, woff2 converted to TTF). Display only: one weight, Ask's headlines.
  GeistSerif: require('../../assets/fonts/GeistSerif-Regular.ttf'),
};

/** App opens (cold and from background) and the current route, for events. */
function useAppEvents(dbReady: boolean) {
  const pathname = usePathname();
  useEffect(() => setTelemetryScreen(pathname), [pathname]);
  useEffect(() => {
    if (!dbReady) return;
    track('app_open', { kind: 'cold' });
    let last = AppState.currentState;
    const sub = AppState.addEventListener('change', (next) => {
      if (last !== 'active' && next === 'active') track('app_open', { kind: 'resume' });
      last = next;
    });
    return () => sub.remove();
  }, [dbReady]);
}

function AppShell() {
  // Android embeds these at build time (expo-font plugin in app.json, same
  // family names), so the first frame needs no font load. iOS keeps runtime
  // loading: it names faces by PostScript name, which doesn't match "Geist".
  const [fontsLoaded] = useFonts(Platform.OS === 'android' ? {} : RUNTIME_FONTS);
  const db = useDatabaseState();
  const dbReady = db.status === 'ready';
  const scheme = useAppColorScheme();
  useSyncNativeColorScheme();
  const accentTheme = useSettings((s) => s.accentTheme);
  // Paint the OS window + nav containers with the themed background so push /
  // pop gestures never reveal a white flash underneath. Matches --background.
  // (Amber pattern: bridge the palette into the nav theme — the navigator
  // paints every screen container with `background` before JS mounts, and
  // SystemUI covers the root view/overscroll behind routes.)
  const palette = themeHex(scheme, accentTheme);
  const navBackground = palette.background;

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(navBackground).catch(() => {});
  }, [navBackground]);
  useAppEvents(dbReady);

  const dbFailed = db.status === 'error';
  const direct = usePathname() !== '/';
  // The first real screen releases the splash (src/lib/splash.ts); a DB
  // error releases it now so the error screen is never hidden behind it.
  useEffect(() => {
    if (dbFailed) releaseSplash();
    else if (fontsLoaded && dbReady) armSplashSafety(direct ? SPLASH_DIRECT_MS : SPLASH_SAFETY_MS);
  }, [fontsLoaded, dbReady, dbFailed, direct]);

  // AI kill switches (AI-PLATFORM §5): once per app open, never on a timer.
  useEffect(() => {
    if (dbReady) refreshAiFlagsLazily();
  }, [dbReady]);

  // Cache hygiene, once per open: share-card PNGs older than a day (view-shot
  // never deletes its tmpfiles), and the one-time drop of row GIFs.
  useEffect(() => {
    if (!dbReady) return;
    void sweepShareTemp();
    void clearLegacyGifCacheOnce(() => Image.clearDiskCache());
  }, [dbReady]);

  // Edge-to-edge (SDK 58): pushed screens stop above the Android nav bar
  // (3-button nav is 48 dp; fixed content padding only covered gesture nav).
  // Screens that place their own bottom chrome by inset opt out below.
  const navBarInset = useSafeAreaInsets().bottom;

  // A broken DB must show something actionable, never a frozen splash (#163).
  if (db.status === 'error') return <DatabaseErrorScreen error={db.error} onRetry={db.retry} />;
  if (!fontsLoaded || !dbReady) return null;

  const isDark = scheme === 'dark';
  const baseNavTheme = isDark ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...baseNavTheme,
    colors: {
      ...baseNavTheme.colors,
      background: navBackground,
      card: navBackground,
      text: palette.foreground,
      border: palette.border,
      primary: palette.primary,
    },
  };

  return (
    <ThemeProvider value={navTheme}>
      <ErrorBoundary>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        {/* Button nav: no system scrim (enforceContrast off in app.json); the
            buttons follow the app's theme, which can differ from the phone's. */}
        <NavigationBar style={isDark ? 'light' : 'dark'} />
        <GestureHandlerRootView style={{ flex: 1 }}>
          <BottomSheetModalProvider>
            <View className={cn('flex-1', isDark && 'dark', isDark ? `theme-${accentTheme}-dark` : `theme-${accentTheme}`)}>
              {/* Inner boundary: themed fallback with the local-reset escape hatch. */}
              <ErrorBoundary onResetLocalData={resetLocalDataForRecovery} onAfterReset={routeThroughGate}>
                <ToastProvider>
                  <NotificationBootstrap />
                  <WidgetBootstrap />
                  <HealthBootstrap />
                  <UpdateBootstrap />
                  <Stack
                    screenOptions={{
                      headerShown: false,
                      header: stackHeader,
                      contentStyle: { backgroundColor: navBackground, paddingBottom: navBarInset },
                    }}>
                  <Stack.Screen name="index" options={{ contentStyle: { backgroundColor: navBackground } }} />
                  <Stack.Screen name="(onboarding)" options={{ contentStyle: { backgroundColor: navBackground } }} />
                  <Stack.Screen name="(auth)" options={{ contentStyle: { backgroundColor: navBackground } }} />
                  {/* Its own stack adds the inset per screen (tabs and Ask place theirs). */}
                  <Stack.Screen name="(app)" options={{ contentStyle: { backgroundColor: navBackground } }} />
                  <Stack.Screen name="exercise/[id]" options={{ headerShown: true, title: 'Exercise' }} />
                  <Stack.Screen name="workout/[id]" options={{ headerShown: true, title: 'Workout' }} />
                  <Stack.Screen name="session/[id]" options={{ headerShown: false, contentStyle: { backgroundColor: navBackground } }} />
                  <Stack.Screen name="session/reorder/[id]" options={{ headerShown: false }} />
                  <Stack.Screen name="pick-exercise" options={{ headerShown: false }} />
                  <Stack.Screen name="summary/[id]" options={{ headerShown: false }} />
                  {/* Share cards stay pushed (not modal): view-shot cannot
                      capture inside native modals on Android (separate
                      window). The in-screen header keeps the sheet feel. */}
                  <Stack.Screen
                    name="share/[id]"
                    options={{
                      headerShown: false,
                      contentStyle: { backgroundColor: navBackground },
                    }}
                  />
                  <Stack.Screen
                    name="share/week"
                    options={{
                      headerShown: false,
                      contentStyle: { backgroundColor: navBackground },
                    }}
                  />
                  <Stack.Screen
                    name="share/month"
                    options={{
                      headerShown: false,
                      contentStyle: { backgroundColor: navBackground },
                    }}
                  />
                  <Stack.Screen name="edit-workout/[id]" options={{ headerShown: false }} />
                  <Stack.Screen name="+not-found" options={{ title: 'Not Found' }} />
                </Stack>
                  {/* Over everything until the splash hand-off ends (the i becomes Tilt). */}
                  <SplashMorph />
              </ToastProvider>
              </ErrorBoundary>
            </View>
          </BottomSheetModalProvider>
        </GestureHandlerRootView>
      </ErrorBoundary>
    </ThemeProvider>
  );
}

/**
 * Shown instead of crashing when the build's public config is unusable.
 * Plain RN only: fonts, theme and providers may not be up yet.
 */
function ConfigErrorScreen({ problem }: { problem: string }) {
  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, backgroundColor: '#1a1a1a' }}>
      <RNText style={{ color: '#fafafa', fontSize: 20, fontWeight: '700', textAlign: 'center' }}>
        This build is misconfigured
      </RNText>
      <RNText style={{ color: '#a1a1aa', fontSize: 14, marginTop: 8, textAlign: 'center' }}>
        {problem}. Install a newer build.
      </RNText>
    </View>
  );
}

/**
 * Dev auth bypass (`__DEV__` + `EXPO_PUBLIC_DEV_BYPASS_AUTH=1`) skips the
 * Clerk provider entirely so no Clerk key or sign-in is needed for UI work.
 * Production bundles always take the Clerk path (see `isDevAuthBypassEnabled`).
 */
// Before the first render so launch crashes are captured (release builds only).
initMonitoring();

function RootLayout() {
  // Local SQLite reads (src/lib/query-client.ts) — invalidated by table.
  const shell = (
    <QueryClientProvider client={queryClient}>
      <AppShell />
    </QueryClientProvider>
  );
  if (isDevAuthBypassEnabled()) return shell;
  // A bad key would throw inside ClerkProvider and close the app on launch.
  if (CLERK_KEY_PROBLEM) return <ConfigErrorScreen problem={`Sign-in key ${CLERK_KEY_PROBLEM}`} />;
  return (
    <ClerkProvider
      publishableKey={CLERK_PUBLISHABLE_KEY}
      tokenCache={secureTokenCache}>
      {shell}
    </ClerkProvider>
  );
}

export default withMonitoring(RootLayout);
