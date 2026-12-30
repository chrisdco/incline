import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Heart } from 'lucide-react-native';

import { Icon } from '@/components/common/icon';
import { ListSkeleton } from '@/components/common/skeleton';
import { ErrorState } from '@/components/common/states';
import { Caption, Text } from '@/components/common/text';
import { PersonRow } from '@/components/social/person-row';
import { Sheet } from '@/components/ui/sheet';
import { Tappable } from '@/components/ui/tappable';
import { likesLabel } from '@/contracts/social/feed';
import type { SharedWorkout } from '@/contracts/social/people';
import { useFeature } from '@/lib/access';
import { useLike, useLikers, useMyLikes } from '@/lib/likes';
import { useKnownMe } from '@/lib/social';
import type { WorkoutLog } from '@/db/types';

/** The heart under someone else's workout. */
export function LikeButton({ workout }: { workout: SharedWorkout }) {
  const { liked, likes, toggle } = useLike(workout);
  return (
    <Tappable
      onPress={(e) => {
        e.stopPropagation?.();
        toggle();
      }}
      pressedOpacity={0.6}
      accessibilityRole="button"
      accessibilityState={{ selected: liked }}
      accessibilityLabel={`${liked ? 'Liked' : 'Like'} ${workout.name} by ${workout.person}${likes ? `, ${likesLabel(likes)}` : ''}`}
      className="-ml-2.5 h-11 min-w-11 flex-row items-center gap-1.5 self-start px-2.5">
      <Icon icon={Heart} size={20} color={liked ? 'primary' : 'muted-foreground'} filled={liked} />
      {likes ? <Text className={`text-sm font-medium tabular-nums ${liked ? 'text-primary-text' : 'text-muted-foreground'}`}>{likes}</Text> : null}
    </Tappable>
  );
}

/** Likes on my own workout; a tap shows who. Nothing while there are none. */
export function MyLikes({ id, likes, label = false }: { id: string; likes: number; label?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!likes) return null;
  return (
    <>
      <Tappable
        onPress={(e) => {
          e.stopPropagation?.();
          setOpen(true);
        }}
        pressedOpacity={0.6}
        accessibilityRole="button"
        accessibilityLabel={`${likesLabel(likes)}. See who`}
        className="-ml-2.5 h-11 min-w-11 flex-row items-center gap-1.5 self-start px-2.5">
        <Icon icon={Heart} size={label ? 16 : 20} color="muted-foreground" />
        <Text className="text-sm font-medium tabular-nums text-muted-foreground">{label ? likesLabel(likes) : likes}</Text>
      </Tappable>
      <Sheet open={open} onOpenChange={setOpen} title="Liked by" mode="expandable">
        <Likers id={id} likes={likes} open={open} />
      </Sheet>
    </>
  );
}

function Likers({ id, likes, open }: { id: string; likes: number; open: boolean }) {
  const { data, isPending, isError, refetch } = useLikers(id, open);
  if (isPending) return <ListSkeleton count={Math.min(likes, 4)} />;
  if (isError && !data) return <ErrorState title="Couldn’t load who liked it" description="Check your connection and try again." onRetry={() => void refetch()} />;
  // Someone who turned Friends off still counts, without a name.
  const rest = likes - (data?.length ?? 0);
  return (
    <ScrollView>
      <View className="pb-6">
        {data?.map((p) => <PersonRow key={p.handle} person={p} />)}
        {rest > 0 ? <Caption className="py-3">{data?.length ? `And ${rest} more` : `${likesLabel(rest)} from people who left Friends`}</Caption> : null}
      </View>
    </ScrollView>
  );
}

/** On the page of my own workout. */
export function WorkoutLikes({ log }: { log: WorkoutLog }) {
  const allowed = useFeature('social.feed');
  const me = useKnownMe(allowed, true);
  const likes = useMyLikes(log.uuid ? [log.uuid] : [], allowed && me?.on === true);
  return log.uuid ? <MyLikes id={log.uuid} likes={likes[log.uuid] ?? 0} label /> : null;
}
