import { Stack } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CloudSyncProvider } from '@/components/common/cloud-sync-provider';
import { themeHex } from '@/lib/theme';
import { useAppColorScheme } from '@/lib/use-color-scheme';
import { useSettings } from '@/store/settings-store';
import { stackHeader } from '@/components/layout/screen-header';

/** App group: tabs at the root, settings pushed on top (hides the tab bar). */
export default function AppLayout() {
  const scheme = useAppColorScheme();
  const accentTheme = useSettings((s) => s.accentTheme);
  const background = themeHex(scheme, accentTheme).background;
  // Pushed screens stop above the Android nav bar (edge-to-edge, see root layout).
  const navBarInset = useSafeAreaInsets().bottom;
  return (
    <CloudSyncProvider>
      <Stack
        screenOptions={{
          headerShown: false,
          header: stackHeader,
          contentStyle: { backgroundColor: background, paddingBottom: navBarInset },
        }}>
        {/* Tabs and Ask place their own bottom chrome by inset. */}
        <Stack.Screen name="(tabs)" options={{ contentStyle: { backgroundColor: background } }} />
        <Stack.Screen
          name="ai"
          // Full page; a quick fade lets AskScreen's own entrance (mark out of the button) carry the motion.
          options={{ animation: 'fade', animationDuration: 180, contentStyle: { backgroundColor: background } }}
        />
        <Stack.Screen name="exercises" options={{ headerShown: true, title: 'Exercises' }} />
        <Stack.Screen name="settings" options={{ headerShown: true, title: 'Settings' }} />
        <Stack.Screen name="changelog" options={{ headerShown: true, title: "What's new" }} />
        <Stack.Screen name="notifications" options={{ headerShown: true, title: 'Notifications' }} />
        <Stack.Screen name="health" options={{ headerShown: true, title: 'Health' }} />
        <Stack.Screen name="records" options={{ headerShown: true, title: 'Records' }} />
        <Stack.Screen name="progression/[key]" options={{ headerShown: true, title: 'Plateau' }} />
        <Stack.Screen name="appearance" options={{ headerShown: true, title: 'Appearance' }} />
        <Stack.Screen name="gyms" options={{ headerShown: true, title: 'Gyms' }} />
        <Stack.Screen name="gym/[id]" options={{ headerShown: true, title: 'Gym' }} />
        <Stack.Screen name="export" options={{ headerShown: false }} />
        <Stack.Screen name="ai-settings" options={{ headerShown: false }} />
        <Stack.Screen name="ai-consent" options={{ headerShown: false, presentation: 'modal' }} />
        <Stack.Screen name="ai-data-use" options={{ headerShown: true, title: 'AI data use' }} />
        <Stack.Screen name="ai-limit" options={{ headerShown: true, title: 'AI limits' }} />
        <Stack.Screen name="access-paused" options={{ headerShown: false }} />
        <Stack.Screen name="inbox" options={{ headerShown: true, title: 'Inbox' }} />
        <Stack.Screen name="ai-memory" options={{ headerShown: true, title: 'What Incline knows' }} />
        <Stack.Screen name="chat/[id]" options={{ headerShown: true, title: 'Ask' }} />
        <Stack.Screen name="import" options={{ headerShown: false }} />
        <Stack.Screen name="template/[id]" options={{ headerShown: true, title: 'Routine' }} />
        <Stack.Screen name="program/[id]" options={{ headerShown: true, title: 'Plan' }} />
      <Stack.Screen name="program/edit/[id]" options={{ headerShown: true, title: 'Edit plan' }} />
        <Stack.Screen name="measurements" options={{ headerShown: true, title: 'Measurements' }} />
        <Stack.Screen name="log-measurement" options={{ headerShown: false }} />
        <Stack.Screen name="comments/[id]" options={{ headerShown: false, animation: 'slide_from_bottom' }} />
        <Stack.Screen name="calendar" options={{ headerShown: false }} />
        <Stack.Screen name="calculators" options={{ headerShown: false }} />
        {/* Old names → redirect stubs, so existing links keep working. */}
        <Stack.Screen name="bodyweight" options={{ headerShown: false, animation: 'none' }} />
        <Stack.Screen name="calculator" options={{ headerShown: false, animation: 'none' }} />
        <Stack.Screen name="muscle-distribution" options={{ headerShown: false }} />
        <Stack.Screen name="progress-photos" options={{ headerShown: false }} />
        <Stack.Screen name="deload" options={{ headerShown: false }} />
        <Stack.Screen name="program-adjust" options={{ headerShown: false }} />
        <Stack.Screen name="plan-builder" options={{ headerShown: false }} />
        <Stack.Screen name="milestones" options={{ headerShown: false }} />
        <Stack.Screen name="report/week" options={{ headerShown: false }} />
        <Stack.Screen name="report/month" options={{ headerShown: false }} />
        <Stack.Screen name="edit-profile" options={{ headerShown: false }} />
        <Stack.Screen name="privacy" options={{ headerShown: false }} />
        <Stack.Screen name="day/[ms]" options={{ headerShown: false }} />
      </Stack>
    </CloudSyncProvider>
  );
}
