import { useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, type Href } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { documentDirectory, makeDirectoryAsync, copyAsync } from 'expo-file-system/legacy';
import { Eye, FlaskConical, Lock, Pencil, Settings as SettingsIcon, Share2, Users } from 'lucide-react-native';

import { Icon } from '@/components/common/icon';
import { Heading, Caption, Text } from '@/components/common/text';
import { Mascot } from '@/components/common/mascot';
import { SegmentedControl } from '@/components/common/segmented-control';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { BLEED_MARGIN, ListGroup, ListRow, Section, StatBlock } from '@/components/layout';
import { InboxButton } from '@/components/common/inbox-button';
import { PhotoPeek } from '@/components/common/photo-peek';
import { ProfileHeader } from '@/components/profile/profile-header';
import { GoalStrip, PinnedLiftsCard, ToolsRow, WeeklyChartCard } from '@/components/profile/profile-sections';
import { WorkoutFeedCard } from '@/components/workout/workout-feed-card';
import { useProfile, useProfilePage, useProfileWorkouts } from '@/hooks/use-data';
import { tabBarScrollProps } from '@/hooks/use-tab-bar-scroll';
import { useSettings } from '@/store/settings-store';
import { useToast } from '@/components/ui/toast';
import { saveProfile, resetUserData } from '@/db/queries';
import { useFeature } from '@/lib/access';
import { SCREEN_HEADER } from '@/lib/layout';
import { useMyPhotos, usePutOnline } from '@/lib/profile-media';
import { useSocialMe } from '@/lib/social';
import { useTabScreenContent } from '@/hooks/use-tab-content-inset';
import type { SocialMe } from '@/contracts/social/people';
import {
  SECTION_COPY,
  hiddenSections,
  isLockedFor,
  visibleSections,
  type Viewer,
} from '@/contracts/social/visibility';

function friendsLine(me: SocialMe | undefined): string {
  if (!me?.on) return 'Follow people and share workouts';
  if (me.requests) return me.requests === 1 ? '1 person wants to follow you' : `${me.requests} people want to follow you`;
  return `${me.followers} follower${me.followers === 1 ? '' : 's'} · ${me.following} following`;
}

type ViewAs = Exclude<Viewer, 'self'>;
const VIEW_AS: { value: ViewAs; label: string }[] = [
  { value: 'follower', label: 'A follower' },
  { value: 'signed_in', label: 'Not following' },
];

/**
 * Profile tab: an identity page (docs/decisions/PROFILE.md). Own view shows
 * everything plus the tools row; "View as" renders the same page through the
 * visibility contract, exactly as a follower or a stranger would see it.
 */
export default function ProfileScreen() {
  const router = useRouter();
  const screenContent = useTabScreenContent();
  const { toast } = useToast();
  const unit = useSettings((s) => s.unit);
  const showStreaks = useSettings((s) => s.showStreaks);
  const weekStartsOn = useSettings((s) => (s.weekStartsOn === 'sunday' ? 0 : 1));
  const weeklyGoal = useSettings((s) => s.weeklyWorkoutGoal);
  const { data: profile, refetch } = useProfile();
  const photos = useMyPhotos(profile);
  const putOnline = usePutOnline();
  const { data: page } = useProfilePage(profile?.pinnedLifts ?? [], weekStartsOn);
  const { data: workouts } = useProfileWorkouts(5);
  const friends = useFeature('social.follow');
  const social = useSocialMe(friends);
  const [peek, setPeek] = useState(false);
  const [viewAs, setViewAs] = useState<ViewAs | null>(null);

  const pickAvatar = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Allow photo access to set a profile picture.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const dir = `${documentDirectory}avatars/`;
    await makeDirectoryAsync(dir, { intermediates: true });
    const localUri = `${dir}avatar_${Date.now()}.jpg`;
    await copyAsync({ from: result.assets[0].uri, to: localUri });
    await saveProfile({ avatarUrl: localUri });
    putOnline('avatar', localUri);
    refetch();
    toast({ title: 'Profile photo updated', variant: 'success' });
  };

  if (!profile) return <SafeAreaView className="flex-1 bg-background" edges={['top']} />;

  const viewer: Viewer = viewAs ?? 'self';
  const own = viewer === 'self';
  const account = profile.accountVisibility;
  const can = visibleSections(viewer, account, profile.visibility);
  const locked = isLockedFor(viewer, account);
  const hidden = own ? [] : hiddenSections(viewer, account, profile.visibility);
  const noWorkouts = (page?.totalWorkouts ?? 0) === 0;

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      {viewAs ? (
        <View className="gap-3 bg-primary/15 px-4 py-3">
          <View className="flex-row items-center justify-between">
            <Text className="text-sm font-semibold text-primary-text">Viewing your profile as</Text>
            <Pressable onPress={() => setViewAs(null)} hitSlop={8} accessibilityRole="button">
              <Text className="text-sm font-semibold text-primary-text">Done</Text>
            </Pressable>
          </View>
          <SegmentedControl values={VIEW_AS} value={viewAs} onChange={setViewAs} />
        </View>
      ) : null}

      <ScrollView {...tabBarScrollProps()} showsVerticalScrollIndicator={false} contentContainerStyle={screenContent}>
        {own ? (
          <View className={`${SCREEN_HEADER} flex-row items-center justify-between px-0`}>
            <Heading>Profile</Heading>
            <View className="flex-row items-center gap-2">
              <InboxButton />
              <Pressable
                onPress={() => router.push('/(app)/settings')}
                className="h-10 w-10 items-center justify-center rounded-full bg-muted"
                accessibilityRole="button"
                accessibilityLabel="Settings">
                <Icon icon={SettingsIcon} size={20} color="foreground" />
              </Pressable>
            </View>
          </View>
        ) : (
          <View className="h-4" />
        )}

        <ProfileHeader
          profile={profile}
          photos={photos}
          own={own}
          showGoal={can.goal && !locked}
          mood={page?.mood.mood}
          onAvatarPress={own ? () => void pickAvatar() : undefined}
          onAvatarLongPress={photos.avatar.uri ? () => setPeek(true) : undefined}
          onMoodPress={() => page && toast({ title: `Tilt: ${page.mood.reason}` })}
          onClaimHandle={() => router.push('/(app)/edit-profile?focus=handle' as Href)}
        />

        {own ? (
          <View className="mt-4 flex-row gap-2">
            <Button
              variant="outline"
              size="sm"
              className="flex-1"
              leftIcon={<Icon icon={Pencil} size={14} color="muted-foreground" />}
              onPress={() => router.push('/(app)/edit-profile' as Href)}>
              Edit profile
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="flex-1"
              leftIcon={<Icon icon={Eye} size={14} color="muted-foreground" />}
              onPress={() => setViewAs('follower')}>
              View as
            </Button>
          </View>
        ) : null}

        <View className="mt-5 flex-row border-y border-divider py-3">
          {can.workouts || own ? <StatBlock label="Workouts" value={page?.totalWorkouts ?? 0} /> : null}
          {can.stats ? <StatBlock label="This week" value={page?.sessionsThisWeek ?? 0} /> : null}
          {can.stats && showStreaks ? <StatBlock label="Streak" value={`${page?.streakWeeks ?? 0} wk`} /> : null}
        </View>

        {locked ? (
          <View className="items-center px-6 py-10">
            <Icon icon={Lock} size={28} color="muted-foreground" />
            <Text className="mt-3 text-base font-semibold text-foreground">This account is private</Text>
            <Caption className="mt-1 text-center">Follow to see workouts, records and stats.</Caption>
          </View>
        ) : (
          <>
            {!own && hidden.length > 0 ? (
              <View className="mt-4 flex-row items-center gap-2 rounded-xl bg-surface1 px-3 py-3">
                <Icon icon={Lock} size={14} color="muted-foreground" />
                <Caption className="flex-1 text-xs">
                  Hidden from them: {hidden.map((k) => SECTION_COPY[k].title.toLowerCase()).join(', ')}
                </Caption>
              </View>
            ) : null}

            {noWorkouts && own ? (
              <View className="mt-6 items-center rounded-2xl bg-surface1 px-6 py-8">
                <Mascot mood="idle" size={28} />
                <Text className="mt-3 text-base font-semibold text-foreground">Your first workout shows up here</Text>
                <Caption className="mt-1 text-center">Weekly charts and records fill in as you train.</Caption>
              </View>
            ) : null}

            {can.stats && page && !noWorkouts ? (
              <Section title="Last 12 weeks">
                <WeeklyChartCard weeks={page.weeks} unit={unit} />
              </Section>
            ) : null}

            {can.records && page ? (
              own || page.pinned.length > 0 ? (
                <Section
                  title="Pinned lifts"
                  action={
                    own && page.pinned.length > 0 ? (
                      <Pressable onPress={() => router.push('/(app)/edit-profile?focus=pinned' as Href)} hitSlop={8}>
                        <Text className="text-sm font-medium text-primary-text">Edit</Text>
                      </Pressable>
                    ) : undefined
                  }>
                  <PinnedLiftsCard
                    pinned={page.pinned}
                    unit={unit}
                    own={own}
                    onEdit={() => router.push('/(app)/edit-profile?focus=pinned' as Href)}
                  />
                </Section>
              ) : null
            ) : null}

            {can.stats && page && !noWorkouts ? (
              <Section title={`Weekly goal · ${page.weeks.length} weeks`}>
                <GoalStrip
                  weeks={page.weeks}
                  weeklyGoal={weeklyGoal}
                  onPress={own ? () => router.push('/(app)/calendar' as Href) : undefined}
                />
              </Section>
            ) : null}

            {own ? (
              <Section title="Tools">
                <ToolsRow />
              </Section>
            ) : null}

            {can.workouts && workouts && workouts.length > 0 ? (
              <Section
                title="Workouts"
                action={
                  own ? (
                    <Pressable onPress={() => router.push('/(app)/(tabs)/workouts' as Href)} hitSlop={8}>
                      <Text className="text-sm font-medium text-primary-text">See all</Text>
                    </Pressable>
                  ) : undefined
                }>
                <View className="gap-2" style={BLEED_MARGIN}>
                  {workouts.map((w) => (
                    <WorkoutFeedCard key={w.id} log={w} unit={unit} profileName={profile.name} avatarUrl={photos.avatar.uri} />
                  ))}
                </View>
              </Section>
            ) : null}
          </>
        )}

        {own ? (
          <Section title="Sharing">
            <ListGroup>
              {friends ? (
                <ListRow
                  icon={<Icon icon={Users} size={18} color="muted-foreground" />}
                  title="Friends"
                  subtitle={friendsLine(social.data)}
                  onPress={() => router.push('/(app)/people' as Href)}>
                  <Badge variant="neutral">Beta</Badge>
                </ListRow>
              ) : null}
              <ListRow
                icon={<Icon icon={Share2} size={18} color="muted-foreground" />}
                title="Privacy"
                subtitle={account === 'private' ? 'Private account · who sees what' : 'Public account · who sees what'}
                onPress={() => router.push('/(app)/privacy' as Href)}
              />
            </ListGroup>
          </Section>
        ) : null}

        {__DEV__ && own ? (
          <Section title="Dev tools">
            <ListGroup>
              <ListRow
                icon={<Icon icon={FlaskConical} size={18} color="muted-foreground" />}
                title="Reset logs and profile"
                subtitle="Routines kept">
                <Button
                  variant="outline"
                  size="sm"
                  onPress={async () => {
                    await resetUserData();
                    Alert.alert('Done', 'Logs, bodyweight, and profile cleared. Routines kept.');
                    router.replace('/(onboarding)');
                  }}>
                  Reset
                </Button>
              </ListRow>
            </ListGroup>
          </Section>
        ) : null}
      </ScrollView>

      <PhotoPeek uri={photos.avatar.uri} open={peek} onClose={() => setPeek(false)} />
    </SafeAreaView>
  );
}
