import { useDeferredValue, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FlashList } from '@shopify/flash-list';
import { useRouter, type Href } from 'expo-router';

import { FeatureGate } from '@/components/common/feature-gate';
import { ListSkeleton } from '@/components/common/skeleton';
import { SearchBar } from '@/components/common/search-bar';
import { EmptyState, ErrorState } from '@/components/common/states';
import { Text } from '@/components/common/text';
import { ListGroup, ListRow } from '@/components/layout';
import { ScreenHeader } from '@/components/layout/screen-header';
import { FollowButton } from '@/components/social/follow-button';
import { FriendsOff } from '@/components/social/friends-off';
import { PersonRow } from '@/components/social/person-row';
import { PEOPLE_LIST_COPY, SOCIAL_LIMITS, type SocialMe } from '@/contracts/social/people';
import { SCREEN_CONTENT } from '@/lib/layout';
import { usePeopleSearch, useSocialMe } from '@/lib/social';

/** Friends (docs/decisions/FRIENDS.md): find people, and who is connected to me. */
export default function PeopleScreen() {
  return (
    <FeatureGate feature="social.follow" name="Friends">
      <Friends />
    </FeatureGate>
  );
}

function Friends() {
  const me = useSocialMe();
  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <ScreenHeader title="Friends" />
      {me.data?.on ? (
        <Find me={me.data} />
      ) : (
        <View className="flex-1 px-4">
          {me.data ? <FriendsOff me={me.data} /> : me.isError ? <ErrorState title="Could not load Friends" description="Check your connection and try again." onRetry={() => void me.refetch()} /> : <ListSkeleton count={4} />}
        </View>
      )}
    </SafeAreaView>
  );
}

function Find({ me }: { me: SocialMe }) {
  const router = useRouter();
  const [q, setQ] = useState('');
  const query = useDeferredValue(q);
  const found = usePeopleSearch(query);
  const typing = query.trim().replace(/^@+/, '').length >= SOCIAL_LIMITS.searchMin;
  const counts = { requests: me.requests, followers: me.followers, following: me.following };
  return (
    <FlashList
      data={typing ? (found.data ?? []) : []}
      keyExtractor={(p) => p.handle}
      renderItem={({ item }) => (
        <PersonRow person={item}>
          <FollowButton person={item} />
        </PersonRow>
      )}
      ItemSeparatorComponent={() => <View className="h-px bg-hairline" />}
      contentContainerStyle={SCREEN_CONTENT}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View className="mb-2 pt-2">
          <SearchBar value={q} onChangeText={setQ} placeholder="Name or @username" />
        </View>
      }
      ListEmptyComponent={
        !typing ? (
          <ListGroup className="mt-2">
            {(['requests', 'followers', 'following'] as const).map((kind) => (
              <ListRow key={kind} title={PEOPLE_LIST_COPY[kind].title} onPress={() => router.push(`/(app)/people/list/${kind}` as Href)}>
                <Text className={kind === 'requests' && me.requests ? 'font-semibold tabular-nums text-primary-text' : 'tabular-nums text-muted-foreground'}>{counts[kind]}</Text>
              </ListRow>
            ))}
          </ListGroup>
        ) : found.isError ? (
          <ErrorState title="Could not search" description="Check your connection and try again." onRetry={() => void found.refetch()} />
        ) : found.isPending ? (
          <ListSkeleton count={3} />
        ) : (
          <EmptyState mood="idle" act="search" title="Nobody found" description="They may not use Friends yet, or only be found by their exact @username." />
        )
      }
    />
  );
}
