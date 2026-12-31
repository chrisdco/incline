import { useState } from 'react';
import { Alert, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FlashList } from '@shopify/flash-list';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { Lock, MoreHorizontal } from 'lucide-react-native';

import { FeatureGate } from '@/components/common/feature-gate';
import { Icon } from '@/components/common/icon';
import { ListSkeleton } from '@/components/common/skeleton';
import { EmptyState, ErrorState } from '@/components/common/states';
import { Body, Caption, Text } from '@/components/common/text';
import { BLEED_MARGIN, ListRow, SectionLabel, StatBlock } from '@/components/layout';
import { ScreenHeader } from '@/components/layout/screen-header';
import { AnswerButtons } from '@/components/social/answer-buttons';
import { FollowButton, NOTHING_CHANGED } from '@/components/social/follow-button';
import { BannerPhoto } from '@/components/social/banner-photo';
import { PersonAvatar } from '@/components/social/person-avatar';
import { ReportDialog } from '@/components/social/report-dialog';
import { SharedWorkoutCard } from '@/components/social/shared-workout-card';
import { IconButton } from '@/components/ui/icon-button';
import { Sheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { FRIENDS_OFF_COPY, routeHandle, viewerOf, type PersonPage } from '@/contracts/social/people';
import { isLockedFor } from '@/contracts/social/visibility';
import type { Goal } from '@/db/types';
import { useProfile } from '@/hooks/use-data';
import { GOAL_LABELS } from '@/lib/labels';
import { SCREEN_CONTENT } from '@/lib/layout';
import { usePhoto } from '@/lib/profile-media';
import { usePerson, usePersonWorkouts, useSocialActions, useSocialMe } from '@/lib/social';
import { useSettings } from '@/store/settings-store';

/** Someone else's profile: only what the server says this person may see. */
export default function PersonScreen() {
  return (
    <FeatureGate feature="social.follow" name="Friends">
      <Person />
    </FeatureGate>
  );
}

function Person() {
  const handle = routeHandle(useLocalSearchParams<{ handle: string }>().handle);
  const router = useRouter();
  const person = usePerson(handle);
  const me = useSocialMe();
  if (person.data) return <Profile person={person.data} onRefresh={() => void person.refetch()} />;
  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <ScreenHeader title={handle ? `@${handle}` : 'Profile'} />
      <View className="flex-1 px-4">
        {handle && (person.isPending || me.isPending) ? (
          <ListSkeleton count={4} />
        ) : person.isError ? (
          <ErrorState title="Could not load this profile" description="Check your connection and try again." onRetry={() => void person.refetch()} />
        ) : me.data && !me.data.on ? (
          <EmptyState mood="idle" title={FRIENDS_OFF_COPY.title} description={FRIENDS_OFF_COPY.hint} actionLabel="Open Friends" onAction={() => router.push('/(app)/people' as Href)} />
        ) : (
          <EmptyState mood="idle" title="This profile isn’t available" description="The username may have changed, or they don’t use Friends." actionLabel="Go back" onAction={() => router.back()} />
        )}
      </View>
    </SafeAreaView>
  );
}

function Profile({ person, onRefresh }: { person: PersonPage; onRefresh: () => void }) {
  const unit = useSettings((s) => s.unit);
  const own = useProfile().data?.handle === person.handle;
  const locked = !own && isLockedFor(viewerOf(person), person.account);
  const sharesWorkouts = !person.blocked && person.workouts != null;
  const workouts = usePersonWorkouts(person.handle, sharesWorkouts);
  const [menu, setMenu] = useState(false);
  const [reporting, setReporting] = useState(false);
  const { report } = useSocialActions();
  const banner = usePhoto(person.banner);
  const first = person.name.split(' ')[0];
  const stats = ([['Workouts', person.workouts], ['Followers', person.followers], ['Following', person.following]] as const).filter(([, n]) => n != null);

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <ScreenHeader title={`@${person.handle}`} right={own ? null : <IconButton icon={MoreHorizontal} accessibilityLabel={`More options for ${person.name}`} onPress={() => setMenu(true)} />} />
      <FlashList
        data={sharesWorkouts ? (workouts.data?.pages.flatMap((p) => p.items) ?? []) : []}
        keyExtractor={(w) => w.id}
        renderItem={({ item }) => (
          <View style={BLEED_MARGIN}>
            <SharedWorkoutCard workout={item} unit={unit} />
          </View>
        )}
        ItemSeparatorComponent={() => <View className="h-2" />}
        contentContainerStyle={SCREEN_CONTENT}
        onRefresh={() => {
          onRefresh();
          if (sharesWorkouts) void workouts.refetch();
        }}
        refreshing={workouts.isRefetching && !workouts.isFetchingNextPage}
        onEndReached={() => workouts.hasNextPage && !workouts.isFetchingNextPage && void workouts.fetchNextPage()}
        ListHeaderComponent={
          <View className="gap-4 pb-4 pt-2">
            {banner.uri ? (
              <View className="h-28 overflow-hidden rounded-2xl bg-surface2">
                <BannerPhoto photo={banner} />
              </View>
            ) : null}
            <View className="flex-row items-center gap-4">
              <PersonAvatar name={person.name} photo={person.photo} size={72} />
              <View className="min-w-0 flex-1">
                <View className="flex-row items-center gap-1.5">
                  <Text className="shrink text-xl font-bold text-foreground" numberOfLines={2}>
                    {person.name}
                  </Text>
                  {person.account === 'private' ? <Icon icon={Lock} size={14} color="muted-foreground" /> : null}
                </View>
                <Caption>
                  @{person.handle}
                  {person.theirs === 'following' ? ' · follows you' : ''}
                </Caption>
                {person.goal && person.goal in GOAL_LABELS ? <Caption>{GOAL_LABELS[person.goal as Goal]}</Caption> : null}
              </View>
            </View>
            {person.bio.trim() ? <Body className="text-foreground-secondary">{person.bio.trim()}</Body> : null}
            {person.theirs === 'requested' && !person.blocked ? (
              <View className="gap-3 rounded-2xl bg-surface1 p-4">
                <Text className="font-semibold text-foreground">{first} wants to follow you</Text>
                <AnswerButtons person={person} />
              </View>
            ) : null}
            {own ? null : <FollowButton person={person} />}
            {stats.length ? (
              <View className="flex-row border-y border-divider py-3">
                {stats.map(([label, n]) => (
                  <StatBlock key={label} label={label} value={n ?? 0} />
                ))}
              </View>
            ) : null}
            {workouts.data?.pages[0]?.items.length ? <SectionLabel className="mb-0">Workouts</SectionLabel> : null}
          </View>
        }
        ListEmptyComponent={
          person.blocked ? (
            <Note title={`You blocked ${first}`} text="You can’t see or find each other. Unblocking doesn’t bring back who followed whom." />
          ) : locked ? (
            <Note title="This account is private" text={person.mine === 'requested' ? `You asked. You’ll see their workouts if ${first} says yes.` : 'Ask to follow to see their workouts.'} />
          ) : !sharesWorkouts ? (
            <Note title="Workouts aren’t shared" text={person.mine === 'following' ? `${first} keeps them private.` : `${first} shares workouts with followers.`} />
          ) : workouts.isPending ? (
            <ListSkeleton count={3} />
          ) : workouts.isError ? (
            <ErrorState title="Could not load workouts" description="Check your connection and try again." onRetry={() => void workouts.refetch()} />
          ) : (
            <EmptyState mood="idle" title="No workouts yet" description={`${first}’s next one shows up here.`} />
          )
        }
      />
      <Menu person={person} open={menu} onClose={() => setMenu(false)} onReport={() => setReporting(true)} />
      <ReportDialog about={person.handle} title={`Report ${person.name}`} done="We look at every report. You can also block them." send={(reason, note) => report(person.handle, reason, note)} open={reporting} onClose={() => setReporting(false)} />
    </SafeAreaView>
  );
}

function Note({ title, text }: { title: string; text: string }) {
  return (
    <View className="items-center px-6 py-10">
      <Icon icon={Lock} size={28} color="muted-foreground" />
      <Text className="mt-3 text-base font-semibold text-foreground">{title}</Text>
      <Caption className="mt-1 text-center">{text}</Caption>
    </View>
  );
}

function Menu({ person, open, onClose, onReport }: { person: PersonPage; open: boolean; onClose: () => void; onReport: () => void }) {
  const { toast } = useToast();
  const { block, removeFollower } = useSocialActions();
  const ask = (title: string, body: string, confirm: string, work: () => Promise<boolean>, done: string) => {
    onClose();
    Alert.alert(title, body, [
      { text: 'Cancel', style: 'cancel' },
      { text: confirm, style: 'destructive', onPress: () => void work().then((ok) => toast(ok ? { title: done } : NOTHING_CHANGED)) },
    ]);
  };
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()} title={person.name}>
      <View className="px-4 pb-6">
        {person.theirs === 'following' ? (
          <ListRow
            title="Remove follower"
            subtitle="They stop seeing your workouts. They aren’t told."
            onPress={() => ask(`Remove ${person.name}?`, 'They stop seeing your workouts right away. They aren’t told, and can ask again.', 'Remove', () => removeFollower(person.handle), 'Removed')}
          />
        ) : null}
        {person.blocked ? null : (
          <ListRow
            title="Block"
            tone="destructive"
            subtitle="You disappear for each other."
            onPress={() => ask(`Block ${person.name}?`, 'You stop following each other, coaching between you ends, and neither can find the other. They aren’t told.', 'Block', () => block(person.handle), `${person.name} is blocked`)}
          />
        )}
        <ListRow
          title="Report"
          subtitle="Tell Incline about this profile."
          onPress={() => {
            onClose();
            onReport();
          }}
        />
      </View>
    </Sheet>
  );
}
