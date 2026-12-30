import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FlashList } from '@shopify/flash-list';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { FeatureGate } from '@/components/common/feature-gate';
import { ListSkeleton } from '@/components/common/skeleton';
import { EmptyState, ErrorState } from '@/components/common/states';
import { ScreenHeader } from '@/components/layout/screen-header';
import { AnswerButtons } from '@/components/social/answer-buttons';
import { FollowButton } from '@/components/social/follow-button';
import { PersonRow } from '@/components/social/person-row';
import { isPeopleList, PEOPLE_LIST_COPY } from '@/contracts/social/people';
import { SCREEN_CONTENT } from '@/lib/layout';
import { usePeopleList } from '@/lib/social';

/** Requests, followers, following or blocked. */
export default function PeopleListScreen() {
  return (
    <FeatureGate feature="social.follow" name="Friends">
      <List />
    </FeatureGate>
  );
}

function List() {
  const router = useRouter();
  const params = useLocalSearchParams<{ kind: string }>();
  const kind = isPeopleList(params.kind) ? params.kind : 'followers';
  const copy = PEOPLE_LIST_COPY[kind];
  const list = usePeopleList(kind);
  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <ScreenHeader title={copy.title} />
      {/* The list throws when its last row goes, so an empty one is not drawn by it. */}
      {!list.data?.length ? (
        <View className="flex-1 px-4">
          {list.isPending ? (
            <ListSkeleton count={4} />
          ) : list.isError ? (
            <ErrorState title="Could not load this" description="Check your connection and try again." onRetry={() => void list.refetch()} />
          ) : (
            <EmptyState mood="idle" title={copy.empty} description={copy.hint} actionLabel={kind === 'following' ? 'Find people' : undefined} onAction={kind === 'following' ? () => router.back() : undefined} />
          )}
        </View>
      ) : (
      <FlashList
        data={list.data}
        keyExtractor={(p) => p.handle}
        renderItem={({ item }) =>
          kind === 'requests' ? (
            <PersonRow person={item} below={<AnswerButtons person={item} />} />
          ) : (
            <PersonRow person={item}>
              <FollowButton person={item} />
            </PersonRow>
          )
        }
        ItemSeparatorComponent={() => <View className="h-px bg-hairline" />}
        contentContainerStyle={SCREEN_CONTENT}
        onRefresh={() => void list.refetch()}
        refreshing={list.isRefetching}
      />
      )}
    </SafeAreaView>
  );
}
