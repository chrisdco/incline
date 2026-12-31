import { Pressable, View } from 'react-native';
import { AtSign, Lock } from 'lucide-react-native';

import { Icon } from '@/components/common/icon';
import { InitialsAvatar } from '@/components/common/initials-avatar';
import { BannerPhoto } from '@/components/social/banner-photo';
import { Mascot } from '@/components/common/mascot';
import { Body, Caption, Text } from '@/components/common/text';
import { InclineMark } from '@/components/brand/incline-mark';
import { GOAL_LABELS } from '@/lib/labels';
import type { MascotMood } from '@/contracts/visual/mascot';
import type { UserProfile } from '@/db/types';
import type { MediaKind } from '@/contracts/social/media';
import type { Photo } from '@/lib/profile-media';

/**
 * Profile header (PROFILE.md §1): banner, avatar overlapping it, name with
 * Tilt, @handle (or a claim prompt), bio, goal and privacy chips. Pure
 * presentation; the screen decides what a viewer may see.
 */
export function ProfileHeader({
  profile,
  photos,
  own,
  showGoal,
  mood,
  onAvatarPress,
  onAvatarLongPress,
  onMoodPress,
  onClaimHandle,
}: {
  profile: UserProfile;
  /** What shows: mine may be newer than, or only be, the one online. */
  photos: Record<MediaKind, Photo>;
  /** Own view: Tilt, claim prompt and the privacy chip. */
  own: boolean;
  showGoal: boolean;
  mood?: MascotMood;
  onAvatarPress?: () => void;
  onAvatarLongPress?: () => void;
  onMoodPress?: () => void;
  onClaimHandle?: () => void;
}) {
  const name = profile.name.trim() || 'Athlete';
  return (
    <View>
      <View className="h-28 overflow-hidden rounded-2xl bg-surface2">
        <View className="absolute bottom-0 right-2 opacity-10">
          <InclineMark size={96} />
        </View>
        <BannerPhoto photo={photos.banner} />
      </View>

      <Pressable
        onPress={onAvatarPress}
        onLongPress={onAvatarLongPress}
        delayLongPress={300}
        disabled={!onAvatarPress && !onAvatarLongPress}
        accessibilityRole={onAvatarPress ? 'button' : 'image'}
        accessibilityLabel={onAvatarPress ? 'Change profile photo' : `${name}'s photo`}
        className="-mt-10 ml-4 self-start rounded-full border-4 border-background">
        <InitialsAvatar name={profile.name} photo={photos.avatar} size={80} />
      </Pressable>

      <View className="mt-2 flex-row items-center gap-1.5">
        <Text className="shrink text-xl font-bold text-foreground" numberOfLines={1}>
          {name}
        </Text>
        {own && mood ? (
          <Pressable onPress={onMoodPress} hitSlop={8} accessibilityRole="button" accessibilityLabel="Tilt's mood">
            <Mascot mood={mood} size={20} />
          </Pressable>
        ) : null}
      </View>

      {profile.handle ? (
        <Caption className="mt-0.5">@{profile.handle}</Caption>
      ) : own ? (
        <Pressable
          onPress={onClaimHandle}
          accessibilityRole="button"
          className="mt-1 flex-row items-center gap-1 self-start active:opacity-70">
          <Icon icon={AtSign} size={14} color="primary" />
          <Text className="text-sm font-medium text-primary-text">Claim your username</Text>
        </Pressable>
      ) : null}

      {profile.bio.trim() ? <Body className="mt-2 text-foreground-secondary">{profile.bio.trim()}</Body> : null}

      {showGoal || own ? (
        <View className="mt-3 flex-row flex-wrap gap-2">
          {showGoal ? (
            <View className="rounded-xl bg-surface2 px-3 py-1">
              <Text className="text-xs text-foreground-secondary">{GOAL_LABELS[profile.goal]}</Text>
            </View>
          ) : null}
          {own ? (
            <View className="flex-row items-center gap-1 rounded-xl bg-surface2 px-3 py-1">
              {profile.accountVisibility === 'private' ? <Icon icon={Lock} size={11} color="muted-foreground" /> : null}
              <Text className="text-xs text-foreground-secondary">
                {profile.accountVisibility === 'private' ? 'Private account' : 'Public account'}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
