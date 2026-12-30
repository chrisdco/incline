import { useDeferredValue, useEffect, useState } from 'react';
import { Alert, Linking, Platform, ScrollView, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useAnyAi, useFeature } from '@/lib/access';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Vibrate, Search, Ruler, Bell, BellOff, Timer, Zap, Palette, Smile, Cloud, RefreshCw, CalendarDays, EyeOff, MonitorSmartphone, Download, History, Film, FlaskConical, Info, Upload, Trash2, HeartPulse, Moon, Sun, Smartphone, Megaphone, ChevronRight, Shield, ExternalLink,
  TrendingUp,
  Dumbbell, MessageSquare, UserRound } from 'lucide-react-native';
import { DUMBBELL_LOADS } from '@/contracts/coaching/dumbbell-load';
import { AiMark } from '@/components/ai/ai-mark';
import { AskAboutButton } from '@/components/ai/ask-about-button';
import { PhotoStorageRow } from '@/components/account/photo-storage-row';
import { GymsSettingsRow } from '@/components/gyms/gyms-settings-row';
import { useAiSettings } from '@/ai/byok';
import { byokPreset, type ByokConfig } from '@/ai/byok-presets';
import { applyAppUpdate, checkForAppUpdate, updatesEnabled } from '@/features/updates';
import { formatRelease, releaseDetails, releaseInfo } from '@/lib/release';
import { PRIVACY_URL } from '@/lib/web-link';
import { newDotIds } from '@/contracts/releases/whats-new';
import { Icon } from '@/components/common/icon';
import { Mascot } from '@/components/common/mascot';
import { MASCOT_NAME, MASCOT_STYLE_COPY } from '@/contracts/visual/mascot';
import { SearchBar } from '@/components/common/search-bar';
import { AccountSection } from '@/components/account/account-section';
import { sharedText } from '@/contracts/people/coach';
import { useCoachLinks } from '@/lib/coach';
import { searchSettings, SETTINGS } from '@/features/settings-search';
import { musicControlsSupported } from '@/features/music/native';
import { MusicControlsRow } from '@/components/workout/music-controls-row';

import { Caption } from '@/components/common/text';
import { ListGroup, ListRow, Section } from '@/components/layout';
import { Switch } from '@/components/ui/switch';
import { Chip } from '@/components/common/chip';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';
import { useSettings, DEFAULT_REST_OPTIONS } from '@/store/settings-store';
import { AUTONOMY_COPY, PROGRESSION_AUTONOMY } from '@/contracts/coaching/progression';
import { useProfile } from '@/hooks/use-data';
import { useCloudSync } from '@/hooks/use-cloud-sync';
import { clearWorkoutHistory, saveProfile } from '@/db/queries';
import { ACCENT_THEME_LIST, isAuroraAccent } from '@/lib/accent-themes';
import { copyText } from '@/lib/copy';
import { SCREEN_CONTENT } from '@/lib/layout';
import { METRIC_ICONS } from '@/lib/metric-icons';
import { getNotifications, getExactAlarmStatus, requestExactAlarmPermission } from '@/lib/notifications';
import type { Unit } from '@/db/types';

/** Version + stage, and a manual update check (OTA via expo-updates). */
function AboutSection({ show }: { show: (id: string) => boolean }) {
  const { toast } = useToast();
  const [checking, setChecking] = useState(false);
  const [ready, setReady] = useState(false);
  const info = releaseInfo();
  const canUpdate = updatesEnabled();
  const router = useRouter();
  const seenIds = useSettings((s) => s.dismissedAnnouncementIds);
  const [now] = useState(() => Date.now());
  const hasNew = newDotIds(seenIds, now).length > 0;

  const check = async () => {
    setChecking(true);
    const outcome = await checkForAppUpdate();
    setChecking(false);
    if (outcome === 'ready') setReady(true);
    else if (outcome === 'none') toast({ title: 'You’re up to date', variant: 'success' });
    else if (outcome === 'error') toast({ title: 'Couldn’t check for updates', description: 'Try again on a better connection.', variant: 'warning' });
  };

  return (
    <Section title="About">
      <ListGroup>
        {show('version') ? (
          <ListRow
            icon={<Icon icon={Info} size={18} color="muted-foreground" />}
            title="Version"
            subtitle={`${info.updateCreatedAt ? `Updated ${info.updateCreatedAt.toLocaleDateString()}` : 'Built-in bundle'}${info.runtimeVersion ? ` · runtime ${info.runtimeVersion.slice(0, 8)}` : ''} · tap to copy`}
            accessibilityLabel="Version, copy details"
            onPress={() =>
              void copyText(releaseDetails(info), () => toast({ title: 'Build details copied', variant: 'success' }))
            }>
            <Caption>{formatRelease(info)}</Caption>
          </ListRow>
        ) : null}
        {show('changelog') ? (
          <ListRow
            icon={<Icon icon={Megaphone} size={18} color="muted-foreground" />}
            title="What's new"
            subtitle="Every update, newest first"
            accessibilityLabel={hasNew ? "What's new, new items" : "What's new"}
            onPress={() => router.push('/(app)/changelog' as Href)}>
            <View className="flex-row items-center gap-2">
              {hasNew ? <View className="size-2 rounded-full bg-primary" /> : null}
              <Icon icon={ChevronRight} size={18} color="muted-foreground" />
            </View>
          </ListRow>
        ) : null}
        {show('updates') ? (
          <ListRow
            icon={<Icon icon={RefreshCw} size={18} color="muted-foreground" />}
            title="App updates"
            subtitle={canUpdate ? (ready ? 'Downloaded. Restart to apply' : 'Checks automatically on launch') : 'Not available in this build'}>
            {ready ? (
              <Button size="sm" onPress={() => void applyAppUpdate()}>Restart</Button>
            ) : (
              <Button size="sm" variant="outline" disabled={!canUpdate || checking} loading={checking} onPress={() => void check()}>
                Check
              </Button>
            )}
          </ListRow>
        ) : null}
        {show('feedback') ? (
          <ListRow
            icon={<Icon icon={MessageSquare} size={18} color="muted-foreground" />}
            title="Messages"
            subtitle="Report a problem, share an idea or ask"
            onPress={() => router.push('/(app)/messages' as Href)}>
            <Icon icon={ChevronRight} size={18} color="muted-foreground" />
          </ListRow>
        ) : null}
        {show('privacy') ? (
          <ListRow
            icon={<Icon icon={Shield} size={18} color="muted-foreground" />}
            title="Privacy"
            subtitle="What we collect and how to delete your account"
            accessibilityLabel="Privacy, opens in your browser"
            onPress={() => void Linking.openURL(PRIVACY_URL)}>
            <Icon icon={ExternalLink} size={18} color="muted-foreground" />
          </ListRow>
        ) : null}
      </ListGroup>
    </Section>
  );
}

function formatSyncTime(ms: number | null | undefined): string {
  if (!ms) return 'Never';
  try {
    return new Date(ms).toLocaleString();
  } catch {
    return 'Never';
  }
}

/** One-line state for the AI row: off, cloud, or the user's own provider. */
function aiSummary(enabled: boolean, byok: ByokConfig | null): string {
  if (!enabled) return 'Off';
  return byok ? `On · ${byokPreset(byok.presetId).label} (your key)` : 'On · Incline cloud';
}

const MODE_LABELS = { system: 'System', light: 'Light', dark: 'Dark' } as const;
const MODES = ['system', 'light', 'dark'] as const;

/**
 * Settings hub, most-changed first: appearance (mode inline, theme and
 * accent one tap away), basics, rest timer, in-session options, then the
 * linked screens (notifications, health, AI), demos, data and about.
 */
export default function SettingsScreen() {
  const {
    unit, themeMode, accentTheme, hapticsEnabled,
    restSoundEnabled, autoStartRest, defaultRestSeconds, showWarmUpSets, showRpe,
    showSessionGhost, showStreaks,
    dumbbellLoadDefault, setDumbbellLoadDefault,
    progressionAutonomy,
    aiExplanationsEnabled,
    healthConnectEnabled: healthOn,
    calendarHeatMetric, weekStartsOn, keepScreenAwake, widgetHideWeights, weeklyWorkoutGoal,
    workoutRemindersEnabled, weeklyDigestEnabled,
    monthlyRecapEnabled, abandonedNudgeEnabled, streakNudgeEnabled, milestoneNudgeEnabled,
    exerciseMediaStyle, exerciseMediaAnimation, devExerciseMediaOverride,
    mascot,
    setUnit, setThemeMode, setHaptics, setRestSound, setAutoStartRest, setDefaultRestSeconds, setShowWarmUpSets, setShowRpe,
    setShowSessionGhost, setShowStreaks,
    setProgressionAutonomy,
    setCalendarHeatMetric, setWeekStartsOn, setKeepScreenAwake, setWidgetHideWeights, setWeeklyWorkoutGoal,
    setExerciseMediaStyle, setExerciseMediaAnimation, setDevExerciseMediaOverride,
  } = useSettings();
  const router = useRouter();
  // Search filters the same registry the rows render from (settings-search).
  const [query, setQuery] = useState('');
  const on = { 'any-ai': useAnyAi(), 'ai.ask': useFeature('ai.ask'), mcp: useFeature('mcp') } as Partial<Record<string, boolean>>;
  const found = searchSettings(useDeferredValue(query), SETTINGS, (f) => on[f] ?? true);
  const show = (id: string) => found.visible.has(id);
  const showAny = (ids: readonly string[]) => ids.some(show);
  // Android builds with the media-session module only (Build 4+).
  const showMusic = musicControlsSupported() && show('music');
  const aiByok = useAiSettings((s) => s.byok);
  const { data: profile, refetch } = useProfile();
  const coaches = useCoachLinks().data ?? [];
  const { toast } = useToast();
  const { status, pending, syncing, enabled, syncNow } = useCloudSync({ auto: false });
  const [clearOpen, setClearOpen] = useState(false);

  const accent = ACCENT_THEME_LIST.find((t) => t.id === accentTheme) ?? ACCENT_THEME_LIST[0];
  const accentSummary = isAuroraAccent(accentTheme) ? `${accent.label} aurora` : `Classic · ${accent.label}`;
  const notificationsOn = [
    workoutRemindersEnabled, weeklyDigestEnabled, monthlyRecapEnabled,
    abandonedNudgeEnabled, streakNudgeEnabled, milestoneNudgeEnabled,
  ].filter(Boolean).length;

  // Android 14+ denies exact alarms by default; without the grant a rest alert
  // can arrive minutes late, so surface a one-tap fix next to the toggle.
  const [exactAlarmDenied, setExactAlarmDenied] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const mod = getNotifications();
    if (!mod) return;
    let cancelled = false;
    void getExactAlarmStatus(mod).then((alarmStatus) => {
      if (!cancelled) setExactAlarmDenied(alarmStatus === 'denied');
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const allowExactAlarms = async () => {
    const mod = getNotifications();
    if (!mod) return;
    const granted = await requestExactAlarmPermission(mod);
    setExactAlarmDenied(!granted);
  };

  const changeUnit = (u: Unit) => {
    setUnit(u);
    if (profile) saveProfile({ unit: u }).then(refetch);
  };

  const isSyncError = status?.status === 'error' && !!status?.lastError;
  const syncSubtitle = !enabled
    ? 'Sign in to back up'
    : status?.lastError
      ? pending > 0
        ? `${status.lastError} • ${pending} waiting. Tap retry`
        : status.lastError
      : pending > 0
        ? `${pending} change${pending === 1 ? '' : 's'} waiting to upload`
        : `Last synced ${formatSyncTime(status?.lastPullAt ?? status?.lastPushAt)}`;

  const handleSyncPress = async () => {
    const result = await syncNow();
    if (result.ok) {
      toast({
        title: 'Synced',
        description: result.pushed > 0 ? `${result.pushed} pushed` : 'Up to date',
        variant: 'success',
      });
    } else if (result.error) {
      toast({ title: 'Sync failed', description: result.error, variant: 'destructive' });
    } else if (status?.lastError) {
      toast({ title: 'Sync failed', description: status.lastError, variant: 'destructive' });
    }
  };

  const clearHistory = async () => {
    setClearOpen(false);
    await clearWorkoutHistory();
    toast({ title: 'Workout history cleared', variant: 'info' });
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={[]}>
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={SCREEN_CONTENT}>
        <SearchBar value={query} onChangeText={setQuery} placeholder="Search settings" className="mt-2" />
        {query.trim() && found.empty ? (
          <View className="mt-6 items-center gap-3">
            <Caption className="text-center">No settings match “{query.trim()}”.</Caption>
            {/* Search found nothing: Ask answers from the app help (get_help), or says it doesn't know. */}
            <AskAboutButton
              about={{ kind: 'screen', label: 'Settings', ref: 'settings' }}
              label="Ask how to do it"
              question={`In Incline, how do I ${query.trim().slice(0, 80)}?`}
            />
          </View>
        ) : null}
        {found.elsewhere.length > 0 ? (
          <Section title="On other screens" className="mt-4">
            <ListGroup>
              {found.elsewhere.slice(0, 6).map((e) => (
                <ListRow
                  key={e.id}
                  icon={<Icon icon={Search} size={18} color="muted-foreground" />}
                  title={e.title}
                  subtitle={`In ${e.section}`}
                  onPress={() => router.push(e.route as Href)}
                />
              ))}
            </ListGroup>
          </Section>
        ) : null}
        {showAny(['mode', 'theme', 'character']) ? (
          <Section title="Appearance" className="mt-4">
            <ListGroup>
              {show('mode') ? (
                <ListRow stacked icon={<Icon icon={themeMode === 'dark' ? Moon : themeMode === 'light' ? Sun : Smartphone} size={18} color="muted-foreground" />} title="Light or dark" subtitle="System follows your phone">
                  <View className="flex-row flex-wrap gap-2">
                    {MODES.map((m) => (
                      <Chip key={m} label={MODE_LABELS[m]} selected={themeMode === m} onPress={() => setThemeMode(m)} />
                    ))}
                  </View>
                </ListRow>
              ) : null}
              {show('theme') ? (
                <ListRow
                  icon={<Icon icon={Palette} size={18} color="muted-foreground" />}
                  title="Theme and accent"
                  subtitle={accentSummary}
                  onPress={() => router.push('/(app)/appearance' as Href)}
                />
              ) : null}
              {show('character') ? (
                <ListRow
                  icon={<Mascot mood="idle" size={20} fallback={<Icon icon={Smile} size={18} color="muted-foreground" />} />}
                  title="Character"
                  subtitle={mascot === 'off' ? MASCOT_STYLE_COPY.off.label : `${MASCOT_NAME} · ${MASCOT_STYLE_COPY[mascot].label}`}
                  onPress={() => router.push('/(app)/appearance' as Href)}
                />
              ) : null}
            </ListGroup>
          </Section>
        ) : null}

        {showAny(['units', 'weekly-goal', 'streaks', 'week-start', 'calendar-color', 'widget-weights', 'gyms']) ? (
          <Section title="Basics">
            <ListGroup>
              {show('units') ? (
                <ListRow icon={<Icon icon={Ruler} size={18} color="muted-foreground" />} title="Units" subtitle="Displayed across workouts and stats">
                  <View className="flex-row gap-2">
                    <Chip label="kg" selected={unit === 'metric'} onPress={() => changeUnit('metric')} />
                    <Chip label="lb" selected={unit === 'imperial'} onPress={() => changeUnit('imperial')} />
                  </View>
                </ListRow>
              ) : null}
              {show('weekly-goal') ? (
                <ListRow stacked icon={<Icon icon={METRIC_ICONS.sessions} size={18} color="muted-foreground" />} title="Weekly workout goal" subtitle="Sessions per week for consistency tracking">
                  <View className="flex-row flex-wrap gap-1.5">
                    {[0, 3, 4, 5, 6].map((g) => (
                      <Chip key={g} size="sm" label={g === 0 ? 'Off' : `${g}×`} selected={weeklyWorkoutGoal === g} onPress={() => setWeeklyWorkoutGoal(g)} />
                    ))}
                  </View>
                </ListRow>
              ) : null}
              {show('streaks') ? (
                <ListRow icon={<Icon icon={METRIC_ICONS.streak} size={18} color="muted-foreground" />} title="Streaks" subtitle="Weeks in a row. Off hides them on every screen">
                  <Switch value={showStreaks} onValueChange={setShowStreaks} accessibilityLabel="Streaks" />
                </ListRow>
              ) : null}
              {show('week-start') ? (
                <ListRow
                  icon={<Icon icon={CalendarDays} size={18} color="muted-foreground" />}
                  title="Week starts on"
                  subtitle="Calendar grids and day headers">
                  <View className="flex-row gap-2">
                    <Chip label="Mon" selected={weekStartsOn === 'monday'} onPress={() => setWeekStartsOn('monday')} />
                    <Chip label="Sun" selected={weekStartsOn === 'sunday'} onPress={() => setWeekStartsOn('sunday')} />
                  </View>
                </ListRow>
              ) : null}
              {show('calendar-color') ? (
                <ListRow stacked
                  icon={<Icon icon={METRIC_ICONS.sessions} size={18} color="muted-foreground" />}
                  title="Calendar day color"
                  subtitle="What each tinted day represents">
                  <View className="flex-row flex-wrap gap-2">
                    {(
                      [
                        { id: 'presence' as const, label: 'Trained' },
                        { id: 'volume' as const, label: 'Volume' },
                        { id: 'intensity' as const, label: 'Intensity' },
                        { id: 'reps' as const, label: 'Reps' },
                      ]
                    ).map((opt) => (
                      <Chip key={opt.id} size="sm" label={opt.label} selected={calendarHeatMetric === opt.id} onPress={() => setCalendarHeatMetric(opt.id)} />
                    ))}
                  </View>
                </ListRow>
              ) : null}
              {Platform.OS === 'android' && show('widget-weights') ? (
                <ListRow
                  icon={<Icon icon={EyeOff} size={18} color="muted-foreground" />}
                  title="Hide weights on widgets"
                  subtitle="Home screen widgets show sets and reps only">
                  <Switch value={widgetHideWeights} onValueChange={setWidgetHideWeights} accessibilityLabel="Hide weights on widgets" />
                </ListRow>
              ) : null}
              {show('gyms') ? (
                <GymsSettingsRow />
              ) : null}
            </ListGroup>
          </Section>
        ) : null}

        {showAny(['auto-rest', 'default-rest', 'rest-alerts', 'exact-alarms']) ? (
          <Section title="Rest timer">
            <ListGroup>
              {show('auto-rest') ? (
                <ListRow icon={<Icon icon={Zap} size={18} color="muted-foreground" />} title="Auto-start rest timer" subtitle="Begin countdown when you finish a set">
                  <Switch value={autoStartRest} onValueChange={setAutoStartRest} accessibilityLabel="Auto-start rest timer" />
                </ListRow>
              ) : null}
              {show('default-rest') ? (
                <ListRow stacked icon={<Icon icon={Timer} size={18} color="muted-foreground" />} title="Default rest" subtitle="Used for newly added exercises">
                  <View className="flex-row flex-wrap gap-1.5">
                    {DEFAULT_REST_OPTIONS.map((s) => (
                      <Chip key={s} size="sm" label={`${s}s`} selected={defaultRestSeconds === s} onPress={() => setDefaultRestSeconds(s)} />
                    ))}
                  </View>
                </ListRow>
              ) : null}
              {show('rest-alerts') ? (
                <ListRow icon={<Icon icon={restSoundEnabled ? Bell : BellOff} size={18} color="muted-foreground" />} title="Rest timer alerts" subtitle="Chime in-app, a countdown on the lock screen, and an alert if you leave the session">
                  <Switch value={restSoundEnabled} onValueChange={setRestSound} accessibilityLabel="Rest timer alerts" />
                </ListRow>
              ) : null}
              {Platform.OS === 'android' && restSoundEnabled && exactAlarmDenied && show('exact-alarms') ? (
                <ListRow
                    icon={<Icon icon={Timer} size={18} color="muted-foreground" />}
                    title="Precise rest alerts"
                    subtitle="Allow exact alarms so rest alerts arrive on time">
                    <Chip label="Allow" onPress={allowExactAlarms} />
                  </ListRow>
              ) : null}
            </ListGroup>
          </Section>
        ) : null}

        {showAny(['warmup-button', 'rpe', 'ghost', 'dumbbell', 'keep-awake', 'haptics']) || showMusic ? (
          <Section title="During a workout">
            <ListGroup>
              {show('warmup-button') ? (
                <ListRow icon={<Icon icon={METRIC_ICONS.warmUp} size={18} color="muted-foreground" />} title="Warm-up set button" subtitle="Quick 50% set in the session">
                  <Switch value={showWarmUpSets} onValueChange={setShowWarmUpSets} accessibilityLabel="Warm-up set button" />
                </ListRow>
              ) : null}
              {show('rpe') ? (
                <ListRow icon={<Icon icon={METRIC_ICONS.rpe} size={18} color="muted-foreground" />} title="RPE after working sets" subtitle="Optional 1–10. Never required to complete a set">
                  <Switch value={showRpe} onValueChange={setShowRpe} accessibilityLabel="RPE after working sets" />
                </ListRow>
              ) : null}
              {show('ghost') ? (
                <ListRow
                  icon={<Icon icon={History} size={18} color="muted-foreground" />}
                  title="Last-session comparison"
                  subtitle="Show last time on the workout preview and live session">
                  <Switch value={showSessionGhost} onValueChange={setShowSessionGhost} accessibilityLabel="Last-session comparison" />
                </ListRow>
              ) : null}
              {show('dumbbell') ? (
                <ListRow
                  stacked
                  icon={<Icon icon={Dumbbell} size={18} color="muted-foreground" />}
                  title="Dumbbell weight"
                  subtitle="What you type for dumbbell exercises. Change it per exercise from its ⋯ menu">
                  <View className="flex-row flex-wrap gap-1.5">
                    {DUMBBELL_LOADS.map((m) => (
                      <Chip
                        key={m}
                        size="sm"
                        label={m === 'each' ? 'One dumbbell' : 'Both together'}
                        selected={dumbbellLoadDefault === m}
                        onPress={() => setDumbbellLoadDefault(m)}
                      />
                    ))}
                  </View>
                </ListRow>
              ) : null}
              {show('keep-awake') ? (
                <ListRow icon={<Icon icon={MonitorSmartphone} size={18} color="muted-foreground" />} title="Keep screen on" subtitle="While a workout session is open">
                  <Switch value={keepScreenAwake} onValueChange={setKeepScreenAwake} accessibilityLabel="Keep screen on during workout" />
                </ListRow>
              ) : null}
              {showMusic ? <MusicControlsRow /> : null}
              {show('haptics') ? (
                <ListRow icon={<Icon icon={Vibrate} size={18} color="muted-foreground" />} title="Haptics" subtitle="Subtle vibration feedback">
                  <Switch value={hapticsEnabled} onValueChange={setHaptics} accessibilityLabel="Haptics" />
                </ListRow>
              ) : null}
            </ListGroup>
          </Section>
        ) : null}

        {showAny(['plateau']) || (show('coach') && coaches.length) ? (
          <Section title="Coaching">
            <ListGroup>
              {show('coach')
                ? coaches.map((c) => (
                    <ListRow
                      key={c.id}
                      icon={<Icon icon={UserRound} size={18} color="muted-foreground" />}
                      title={c.status === 'pending' ? `${c.from_name} wants to coach you` : `${c.from_name}, your coach`}
                      subtitle={sharedText(c)}
                      onPress={() => router.push(`/(app)/coach/${c.id}` as Href)}
                    />
                  ))
                : null}
              {show('plateau') ? (
                <ListRow stacked
                  icon={<Icon icon={TrendingUp} size={18} color="muted-foreground" />}
                  title="Plateau fixes"
                  subtitle={AUTONOMY_COPY[progressionAutonomy].detail}>
                  <View className="flex-row flex-wrap gap-2">
                    {PROGRESSION_AUTONOMY.map((mode) => (
                      <Chip key={mode} size="sm" label={AUTONOMY_COPY[mode].label} selected={progressionAutonomy === mode} onPress={() => setProgressionAutonomy(mode)} />
                    ))}
                  </View>
                </ListRow>
              ) : null}
            </ListGroup>
          </Section>
        ) : null}

        {showAny(['notifications', 'health', 'ai']) ? (
          <Section title={on['any-ai'] ? 'Notifications, health and AI' : 'Notifications and health'}>
            <ListGroup>
              {show('notifications') ? (
                <ListRow
                  icon={<Icon icon={Bell} size={18} color="muted-foreground" />}
                  title="Notifications"
                  subtitle={notificationsOn ? `${notificationsOn} on` : 'Off'}
                  onPress={() => router.push('/(app)/notifications' as Href)}
                />
              ) : null}
              {Platform.OS === 'android' && show('health') ? (
                <ListRow
                    icon={<Icon icon={HeartPulse} size={18} color="muted-foreground" />}
                    title="Health"
                    subtitle={healthOn ? 'Health Connect on' : 'Off'}
                    onPress={() => router.push('/(app)/health' as Href)}
                  />
              ) : null}
              {show('ai') ? (
                <ListRow
                  icon={<Icon icon={AiMark} size={18} color="muted-foreground" />}
                  title="AI coaching"
                  subtitle={aiSummary(aiExplanationsEnabled, aiByok)}
                  onPress={() => router.push('/(app)/ai-settings' as Href)}
                  accessibilityLabel="AI settings"
                />
              ) : null}
            </ListGroup>
          </Section>
        ) : null}

        {showAny(['demo-images', 'demo-motion']) ? (
          <Section title="Exercise demos">
            <ListGroup>
              {show('demo-images') ? (
                <ListRow stacked
                  icon={<Icon icon={Film} size={18} color="muted-foreground" />}
                  title="Demonstration images"
                  subtitle="Auto uses GIFs first, illustrations fill the gaps">
                  <View className="flex-row flex-wrap gap-2">
                    <Chip label="Auto" selected={exerciseMediaStyle === 'auto'} onPress={() => setExerciseMediaStyle('auto')} />
                    <Chip label="GIFs" selected={exerciseMediaStyle === 'gif'} onPress={() => setExerciseMediaStyle('gif')} />
                    <Chip label="Illustrations" selected={exerciseMediaStyle === 'illustration'} onPress={() => setExerciseMediaStyle('illustration')} />
                  </View>
                </ListRow>
              ) : null}
              {show('demo-motion') ? (
                <ListRow
                  icon={<Icon icon={Timer} size={18} color="muted-foreground" />}
                  title="Illustration motion"
                  subtitle="Cycle frames, or hold one pose">
                  <View className="flex-row gap-2">
                    <Chip label="Cycle" selected={exerciseMediaAnimation === 'cycle'} onPress={() => setExerciseMediaAnimation('cycle')} />
                    <Chip label="Static" selected={exerciseMediaAnimation === 'static'} onPress={() => setExerciseMediaAnimation('static')} />
                  </View>
                </ListRow>
              ) : null}
            </ListGroup>
            <Caption className="mt-2 text-xs">Illustrations by Bryl Lim / Everkinetic · CC BY-SA 4.0</Caption>
          </Section>
        ) : null}

        {showAny(['backup']) ? (
          <Section title="Backup">
            <ListGroup>
              {show('backup') ? (
                <ListRow
                  icon={
                    isSyncError && !syncing ? (
                      // Tilt with a wrench on a sync error; Off keeps the red cloud.
                      <Mascot mood="concerned" prop="wrench" size={18} fallback={<Icon icon={Cloud} size={18} color="destructive" />} />
                    ) : (
                      <Icon icon={Cloud} size={18} color="muted-foreground" />
                    )
                  }
                  title={syncing ? 'Syncing…' : isSyncError ? 'Sync error' : 'Backup & restore'}
                  subtitle={syncSubtitle}>
                  <Button
                    size="icon"
                    variant="tonal"
                    disabled={!enabled || syncing}
                    onPress={() => void handleSyncPress()}
                    accessibilityLabel={isSyncError ? 'Retry sync' : 'Sync now'}>
                    <Icon icon={RefreshCw} size={16} color={isSyncError ? 'destructive' : 'primary'} />
                  </Button>
                </ListRow>
              ) : null}
            </ListGroup>
          </Section>
        ) : null}

        {showAny(['export', 'import', 'photo-storage', 'clear-history']) ? (
          <Section title="Your data">
            <ListGroup>
              {show('export') ? (
                <ListRow
                  icon={<Icon icon={Download} size={18} color="muted-foreground" />}
                  title="Download your data"
                  subtitle="Choose workouts, measurements, and format"
                  onPress={() => router.push('/(app)/export' as Href)}
                  accessibilityLabel="Export your data"
                />
              ) : null}
              {show('import') ? (
                <ListRow
                  icon={<Icon icon={Upload} size={18} color="muted-foreground" />}
                  title="Import from Strong / Hevy"
                  subtitle="Bring your workout history from a CSV export"
                  onPress={() => router.push('/(app)/import' as Href)}
                />
              ) : null}
              {show('photo-storage') ? (
                <PhotoStorageRow />
              ) : null}
              {show('clear-history') ? (
                <ListRow
                  icon={<Icon icon={Trash2} size={18} color="destructive" />}
                  title="Clear workout history"
                  subtitle="Deletes every completed workout"
                  tone="destructive"
                  onPress={() => setClearOpen(true)}
                />
              ) : null}
            </ListGroup>
          </Section>
        ) : null}

        <AccountSection show={show} />

        {show('version') || show('changelog') || show('updates') || show('feedback') || show('privacy') ? <AboutSection show={show} /> : null}

        {__DEV__ ? (
          <Section title="Dev tools">
            <ListGroup>
              <ListRow stacked
                icon={<Icon icon={FlaskConical} size={18} color="muted-foreground" />}
                title="Force media source"
                subtitle="Overrides the preference above. Testing only">
                <View className="flex-row flex-wrap gap-2">
                  <Chip label="Off" selected={devExerciseMediaOverride === 'off'} onPress={() => setDevExerciseMediaOverride('off')} />
                  <Chip label="Auto" selected={devExerciseMediaOverride === 'auto'} onPress={() => setDevExerciseMediaOverride('auto')} />
                  <Chip label="GIFs" selected={devExerciseMediaOverride === 'gif'} onPress={() => setDevExerciseMediaOverride('gif')} />
                  <Chip label="Illustrations" selected={devExerciseMediaOverride === 'illustration'} onPress={() => setDevExerciseMediaOverride('illustration')} />
                </View>
              </ListRow>
            </ListGroup>
          </Section>
        ) : null}

        <Caption className="mt-6 text-center">Incline · Built with Expo</Caption>
      </ScrollView>

      <Dialog
        open={clearOpen}
        onOpenChange={setClearOpen}
        title="Clear all history?"
        description={
          pending > 0
            ? `This permanently deletes every completed workout. ${pending} unsynced change${pending === 1 ? '' : 's'} will upload afterward. Cleared items sync as deletions.`
            : 'This permanently deletes every completed workout. This cannot be undone. Export a copy first if you might want it.'
        }
        footer={
          <>
            {/* Export first + a second confirm: this is unrecoverable (#162). */}
            <Button
              variant="outline"
              onPress={() => {
                setClearOpen(false);
                router.push('/(app)/export' as Href);
              }}>
              Export first
            </Button>
            <Button variant="outline" onPress={() => setClearOpen(false)}>Cancel</Button>
            <Button
              variant="destructive"
              onPress={() =>
                Alert.alert('Delete every workout?', 'Your history, PRs and stats go too. There is no undo.', [
                  { text: 'Keep history', style: 'cancel' },
                  { text: 'Delete everything', style: 'destructive', onPress: () => void clearHistory() },
                ])
              }>
              Delete
            </Button>
          </>
        }
      />
    </SafeAreaView>
  );
}
