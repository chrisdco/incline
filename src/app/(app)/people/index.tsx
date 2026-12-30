import { useState } from 'react';
import { Share, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FlashList } from '@shopify/flash-list';
import { Share2 } from 'lucide-react-native';
import { useRouter, type Href } from 'expo-router';

import { FeatureGate } from '@/components/common/feature-gate';
import { Icon } from '@/components/common/icon';
import { ListSkeleton } from '@/components/common/skeleton';
import { SearchBar } from '@/components/common/search-bar';
import { EmptyState, ErrorState } from '@/components/common/states';
import { Text } from '@/components/common/text';
import { ListGroup, ListRow } from '@/components/layout';
import { ScreenHeader } from '@/components/layout/screen-header';
import { FollowButton } from '@/components/social/follow-button';
import { FriendsOff } from '@/components/social/friends-off';
import { PersonRow } from '@/components/social/person-row';
import { PEOPLE_LIST_COPY, shareUsername, SOCIAL_LIMITS, type SocialMe } from '@/contracts/social/people';
import { useDebounce } from '@/hooks/use-debounce';
import { Badge } from '@/components/ui/badge';
import { SCREEN_CONTENT } from '@/lib/layout';
import { usePeopleSearch, useSocialMe } from '@/lib/social';
import { WEB_URL } from '@/lib/web-link';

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
      <ScreenHeader title="Friends" right={<Badge variant="neutral" className="mr-2">Beta</Badge>} />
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
  const query = useDebounce(q, 200);
  const found = usePeopleSearch(query);
  const typing = query.trim().replace(/^@+/, '').length >= SOCIAL_LIMITS.searchMin;
  const share = () => {
    if (me.handle) void Share.share({ message: shareUsername(me.handle, WEB_URL) }).catch(() => undefined);
  };
  const counts = { requests: me.requests, followers: me.followers, following: me.following };
  return (
    <View className="flex-1">
      <View className="mb-2 px-4 pt-2">
        <SearchBar value={q} onChangeText={setQ} placeholder="Name or @username" />
      </View>
      {/* The list throws when its last row goes, so an empty one is not drawn by it. */}
      {!typing || !found.data?.length ? (
        <View className="flex-1 px-4">
          {!typing ? (
          <>
          <ListGroup className="mt-2">
            {(['requests', 'followers', 'following'] as const).map((kind) => (
              <ListRow key={kind} title={PEOPLE_LIST_COPY[kind].title} onPress={() => router.push(`/(app)/people/list/${kind}` as Href)}>
                <Text className={kind === 'requests' && me.requests ? 'font-semibold tabular-nums text-primary-text' : 'tabular-nums text-muted-foreground'}>{counts[kind]}</Text>
              </ListRow>
            ))}
          </ListGroup>
          <ListGroup className="mt-4">
            <ListRow
              icon={<Icon icon={Share2} size={18} color="muted-foreground" />}
              title="Share your username"
              subtitle={`Friends find you as @${me.handle}`}
              onPress={share}
            />
          </ListGroup>
          </>
        ) : found.isError ? (
          <ErrorState title="Could not search" description="Check your connection and try again." onRetry={() => void found.refetch()} />
        ) : found.isPending ? (
          <ListSkeleton count={3} />
        ) : (
          <EmptyState mood="idle" act="search" title="Nobody found" description="They may not use Friends yet, or only be found by their exact @username." actionLabel="Share your username" onAction={share} />
        )}
        </View>
      ) : (
    <FlashList
      data={found.data}
      keyExtractor={(p) => p.handle}
      renderItem={({ item }) => (
        <PersonRow person={item}>
          <FollowButton person={item} />
        </PersonRow>
      )}
      ItemSeparatorComponent={() => <View className="h-px bg-hairline" />}
      contentContainerStyle={SCREEN_CONTENT}
      keyboardShouldPersistTaps="handled"
    />
      )}
    </View>
  );
}
