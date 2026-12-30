import { Linking, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Bell, BellOff, CalendarDays, ClipboardList, History, Inbox, Timer, Zap } from 'lucide-react-native';
import { useShallow } from 'zustand/react/shallow';
import { usePlanRemindersActive } from '@/hooks/use-plan-reminder-sync';

import { Icon } from '@/components/common/icon';
import { Chip } from '@/components/common/chip';
import { ListGroup, ListRow, Section } from '@/components/layout';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/toast';
import { useSettings, WORKOUT_REMINDER_TIME_PRESETS } from '@/store/settings-store';
import { SCREEN_CONTENT } from '@/lib/layout';
import { METRIC_ICONS } from '@/lib/metric-icons';
import { notificationsAvailable, prepareNotifications, NOTIFICATION_CHANNELS } from '@/lib/notifications';
import { PUSH_KINDS, PUSH_READY } from '@/contracts/inbox/push';
import { useInbox } from '@/lib/inbox';
import { requestPushPermission } from '@/lib/push/registration';
import { usePushStore, type PushStatus } from '@/store/push-store';

const WEEKDAY_CHIPS: { jsDay: number; label: string }[] = [
  { jsDay: 1, label: 'Mon' },
  { jsDay: 2, label: 'Tue' },
  { jsDay: 3, label: 'Wed' },
  { jsDay: 4, label: 'Thu' },
  { jsDay: 5, label: 'Fri' },
  { jsDay: 6, label: 'Sat' },
  { jsDay: 0, label: 'Sun' },
];

type Channel = (typeof NOTIFICATION_CHANNELS)[keyof typeof NOTIFICATION_CHANNELS];

/** The push row's subtitle says where this phone stands, in plain words. */
function pushSubtitle(enabled: boolean, status: PushStatus): string {
  if (!enabled) return 'Inbox notes on this phone, like AI limit updates';
  switch (status) {
    case 'ready':
      return 'On for this phone';
    case 'denied':
      return 'Blocked in system settings, so nothing arrives';
    case 'unsupported':
      return 'This build can’t get pushes yet. Your inbox still has every note';
    case 'no_account':
      return 'Sign in to get pushes on this phone';
    case 'pending':
      return 'Saved. Turns on when you’re back online';
    default:
      return 'Turning on…';
  }
}

/** Reminders, recaps and nudges, split out of Settings. */
export default function NotificationsScreen() {
  const {
    workoutRemindersEnabled, workoutReminderDays, workoutReminderHour, workoutReminderMinute,
    weeklyDigestEnabled, weeklyDigestHour, weeklyDigestMinute,
    monthlyRecapEnabled, abandonedNudgeEnabled, streakNudgeEnabled, milestoneNudgeEnabled, planRemindersEnabled,
    setPlanRemindersEnabled,
    setWorkoutRemindersEnabled, setWorkoutReminderDays, setWorkoutReminderTime,
    setWeeklyDigestEnabled, setWeeklyDigestTime,
    setMonthlyRecapEnabled, setAbandonedNudgeEnabled, setStreakNudgeEnabled, setMilestoneNudgeEnabled,
    showStreaks,
  } = useSettings();
  const { toast } = useToast();
  const push = usePushStore(
    useShallow((s) => ({ enabled: s.enabled, status: s.status, muted: s.mutedKinds, setEnabled: s.setEnabled, setKind: s.setKindEnabled })),
  );
  // Staff-only kinds show only to people who get them (an item of that kind, or a mute already set).
  const { data: inboxItems } = useInbox({ enabled: push.enabled });
  const pushKinds = PUSH_KINDS.filter(
    (k) => !('staff' in k) || push.muted.includes(k.kind) || (inboxItems ?? []).some((i) => i.kind === k.kind),
  );

  /** On: ask first, then save the choice either way so allowing it later in system settings just works. */
  const togglePush = async (next: boolean) => {
    if (!next) {
      push.setEnabled(false);
      return;
    }
    if (!notificationsAvailable) {
      toast({ title: 'Push needs a dev build', description: 'Notifications are unavailable in Android Expo Go', variant: 'warning' });
      return;
    }
    const answer = await requestPushPermission();
    push.setEnabled(true);
    if (answer === 'denied') {
      toast({
        title: 'Notifications are off for Incline',
        description: 'Allow them in system settings to get pushes',
        variant: 'warning',
        action: { label: 'Settings', onPress: () => void Linking.openSettings() },
      });
    }
  };
  const planOwns = usePlanRemindersActive();

  /** Turning a toggle on asks for permission on its channel first. */
  const gate = async (next: boolean, set: (v: boolean) => void, channel: Channel, feature: string, what: string) => {
    if (!next) {
      set(false);
      return;
    }
    if (!notificationsAvailable) {
      toast({
        title: `${feature} need a dev build`,
        description: 'Local alerts are unavailable in Android Expo Go',
        variant: 'warning',
      });
      return;
    }
    const mod = await prepareNotifications(channel);
    if (!mod) {
      toast({ title: 'Permission needed', description: `Allow notifications to ${what}`, variant: 'warning' });
      return;
    }
    set(true);
  };
  const digestGate = (next: boolean, set: (v: boolean) => void, feature: string) =>
    void gate(next, set, NOTIFICATION_CHANNELS.digests, feature, `enable ${feature.toLowerCase()}`);

  const toggleReminderDay = (jsDay: number) => {
    const has = workoutReminderDays.includes(jsDay);
    if (has && workoutReminderDays.length === 1) {
      toast({ title: 'Keep at least one day', variant: 'warning' });
      return;
    }
    setWorkoutReminderDays(has ? workoutReminderDays.filter((d) => d !== jsDay) : [...workoutReminderDays, jsDay]);
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={[]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={SCREEN_CONTENT}>
        {PUSH_READY ? <Section title="Inbox" className="mt-4">
          <ListGroup>
            <ListRow
              icon={<Icon icon={push.enabled && push.status !== 'denied' ? Inbox : BellOff} size={18} color="muted-foreground" />}
              title="Push notifications"
              subtitle={pushSubtitle(push.enabled, push.status)}>
              <Switch value={push.enabled} onValueChange={(v) => void togglePush(v)} accessibilityLabel="Push notifications" />
            </ListRow>
            {push.enabled && push.status === 'denied' ? (
              <ListRow
                icon={<Icon icon={Bell} size={18} color="muted-foreground" />}
                title="Allow notifications"
                subtitle="Incline can’t show pushes until you allow it">
                <Chip label="Settings" onPress={() => void Linking.openSettings()} />
              </ListRow>
            ) : null}
            {push.enabled
              ? pushKinds.map((k) => (
                  <ListRow key={k.kind} title={k.label} subtitle={k.hint}>
                    <Switch
                      value={!push.muted.includes(k.kind)}
                      onValueChange={(v) => push.setKind(k.kind, v)}
                      accessibilityLabel={k.label}
                    />
                  </ListRow>
                ))
              : null}
          </ListGroup>
        </Section> : null}

        <Section title="Reminders" className={PUSH_READY ? undefined : 'mt-4'}>
          <ListGroup>
            <ListRow
              icon={<Icon icon={Bell} size={18} color="muted-foreground" />}
              title="Workout reminders"
              subtitle={planOwns ? 'Paused while plan reminders cover your active plan' : 'Local weekly alerts on the days you choose'}>
              <Switch
                value={workoutRemindersEnabled}
                onValueChange={(v) =>
                  void gate(v, setWorkoutRemindersEnabled, NOTIFICATION_CHANNELS.workoutReminders, 'Reminders', 'schedule workout reminders')
                }
                accessibilityLabel="Workout reminders"
              />
            </ListRow>
            {workoutRemindersEnabled ? (
              <ListRow stacked icon={<Icon icon={CalendarDays} size={18} color="muted-foreground" />} title="Days" subtitle="Tap to include or remove">
                <View className="flex-row flex-wrap gap-1.5">
                  {WEEKDAY_CHIPS.map((d) => (
                    <Chip
                      key={d.jsDay}
                      size="sm"
                      label={d.label}
                      selected={workoutReminderDays.includes(d.jsDay)}
                      onPress={() => toggleReminderDay(d.jsDay)}
                    />
                  ))}
                </View>
              </ListRow>
            ) : null}
            <ListRow
              icon={<Icon icon={ClipboardList} size={18} color="muted-foreground" />}
              title="Plan reminders"
              subtitle="Your active plan's session days, phase starts and a Sunday check-in. One a day at most.">
              <Switch
                value={planRemindersEnabled}
                onValueChange={(v) =>
                  void gate(v, setPlanRemindersEnabled, NOTIFICATION_CHANNELS.workoutReminders, 'Plan reminders', 'schedule plan reminders')
                }
                accessibilityLabel="Plan reminders"
              />
            </ListRow>
            {workoutRemindersEnabled || planRemindersEnabled ? (
              <ListRow stacked icon={<Icon icon={Timer} size={18} color="muted-foreground" />} title="Time" subtitle="Same time for workout and plan reminders">
                <View className="flex-row flex-wrap gap-1.5">
                  {WORKOUT_REMINDER_TIME_PRESETS.map((t) => (
                    <Chip
                      key={t.label}
                      size="sm"
                      label={t.label}
                      selected={workoutReminderHour === t.hour && workoutReminderMinute === t.minute}
                      onPress={() => setWorkoutReminderTime(t.hour, t.minute)}
                    />
                  ))}
                </View>
              </ListRow>
            ) : null}
          </ListGroup>
        </Section>

        <Section title="Recaps">
          <ListGroup>
            <ListRow
              icon={<Icon icon={METRIC_ICONS.sessions} size={18} color="muted-foreground" />}
              title="Sunday digest"
              subtitle="Optional local alert with your week summary">
              <Switch
                value={weeklyDigestEnabled}
                onValueChange={(v) =>
                  void gate(v, setWeeklyDigestEnabled, NOTIFICATION_CHANNELS.digests, 'Digests', 'schedule the weekly digest')
                }
                accessibilityLabel="Sunday weekly digest"
              />
            </ListRow>
            {weeklyDigestEnabled ? (
              <ListRow stacked icon={<Icon icon={Timer} size={18} color="muted-foreground" />} title="Time" subtitle="Fires every Sunday">
                <View className="flex-row flex-wrap gap-1.5">
                  {WORKOUT_REMINDER_TIME_PRESETS.map((t) => (
                    <Chip
                      key={`digest-${t.label}`}
                      size="sm"
                      label={t.label}
                      selected={weeklyDigestHour === t.hour && weeklyDigestMinute === t.minute}
                      onPress={() => setWeeklyDigestTime(t.hour, t.minute)}
                    />
                  ))}
                </View>
              </ListRow>
            ) : null}
            <ListRow
              icon={<Icon icon={CalendarDays} size={18} color="muted-foreground" />}
              title="Monthly recap"
              subtitle="1st of the month, same time as the digest">
              <Switch
                value={monthlyRecapEnabled}
                onValueChange={(v) => digestGate(v, setMonthlyRecapEnabled, 'Monthly recaps')}
                accessibilityLabel="Monthly recap"
              />
            </ListRow>
          </ListGroup>
        </Section>

        <Section title="Nudges">
          <ListGroup>
            <ListRow
              icon={<Icon icon={History} size={18} color="muted-foreground" />}
              title="Forgotten workout"
              subtitle="One ping if a workout sits idle 25+ min">
              <Switch
                value={abandonedNudgeEnabled}
                onValueChange={(v) => digestGate(v, setAbandonedNudgeEnabled, 'Session nudges')}
                accessibilityLabel="Forgotten workout reminder"
              />
            </ListRow>
            {showStreaks ? (
              <ListRow
                icon={<Icon icon={METRIC_ICONS.streak} size={18} color="muted-foreground" />}
                title="Streak at risk"
                subtitle="One late-week ping when a streak has no session yet">
                <Switch
                  value={streakNudgeEnabled}
                  onValueChange={(v) => digestGate(v, setStreakNudgeEnabled, 'Streak nudges')}
                  accessibilityLabel="Streak at risk nudge"
                />
              </ListRow>
            ) : null}
            <ListRow
              icon={<Icon icon={Zap} size={18} color="muted-foreground" />}
              title="Milestones"
              subtitle="One ping when you reach a new one">
              <Switch
                value={milestoneNudgeEnabled}
                onValueChange={(v) => digestGate(v, setMilestoneNudgeEnabled, 'Milestone nudges')}
                accessibilityLabel="Milestone nudges"
              />
            </ListRow>
          </ListGroup>
        </Section>
      </ScrollView>
    </SafeAreaView>
  );
}
