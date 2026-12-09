import { useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { ImagePlus, Plus, X } from 'lucide-react-native';

import { Icon } from '@/components/common/icon';
import { Body, Caption, Text } from '@/components/common/text';
import { Card } from '@/components/ui/card';
import { Tappable } from '@/components/ui/tappable';
import { BLEED_MARGIN, RowIcon } from '@/components/layout';
import { cn } from '@/lib/cn';
import type { WorkoutPhoto } from '@/db/types';
import { MAX_SESSION_PHOTOS } from '@/db/queries';

const HERO_ASPECT = 4 / 3;
const THUMB = 56;

/** Camera / library prompt shared by the add row and the add tile. */
function usePhotoPicker(count: number, onAdd: (uris: string[]) => void) {
  const remaining = MAX_SESSION_PHOTOS - count;

  const pick = async (source: 'library' | 'camera') => {
    if (source === 'camera') {
      const cam = await ImagePicker.requestCameraPermissionsAsync();
      if (cam.status !== 'granted') {
        Alert.alert('Permission needed', 'Allow camera access to take a photo.');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.7 });
      if (result.canceled || !result.assets?.[0]) return;
      onAdd(result.assets.map((a) => a.uri));
      return;
    }
    const lib = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (lib.status !== 'granted') {
      Alert.alert('Permission needed', 'Allow photo access to attach a picture.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: remaining,
      quality: 0.7,
    });
    if (result.canceled || !result.assets?.length) return;
    onAdd(result.assets.slice(0, remaining).map((a) => a.uri));
  };

  const promptAdd = () => {
    if (remaining <= 0) {
      Alert.alert('Photo limit', `A workout holds up to ${MAX_SESSION_PHOTOS} photos.`);
      return;
    }
    Alert.alert('Add photo', 'Attach a picture to this workout.', [
      { text: 'Camera', onPress: () => void pick('camera') },
      { text: 'Library', onPress: () => void pick('library') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  return { remaining, promptAdd };
}

/**
 * No photos yet: one quiet row in the page's own card style, not a dashed
 * box. Photos are what the feed and the profile banner will show, so the
 * row says why to add one.
 */
export function AddWorkoutPhotoRow({ onAdd }: { onAdd: (uris: string[]) => void }) {
  const { promptAdd } = usePhotoPicker(0, onAdd);
  return (
    <Tappable onPress={promptAdd} pressedOpacity={0.6} accessibilityRole="button" accessibilityLabel="Add a photo to this workout">
      <Card className="flex-row items-center gap-3 py-3">
        <RowIcon>
          <Icon icon={ImagePlus} size={18} color="primary" />
        </RowIcon>
        <View className="flex-1">
          <Body className="font-medium text-foreground">Add a photo</Body>
          <Caption className="mt-0.5">See how you change over time</Caption>
        </View>
        <Icon icon={Plus} size={18} color="muted-foreground" />
      </Card>
    </Tappable>
  );
}

/**
 * Once a workout has photos they lead the page: the chosen one large, the
 * rest (and room for more) as a strip under it. Removing asks first; a
 * photo is never dropped on a stray tap.
 */
export function WorkoutPhotoHero({
  photos,
  onAdd,
  onRemove,
  onCompare,
}: {
  photos: WorkoutPhoto[];
  onAdd: (uris: string[]) => void;
  onRemove: (photoId: number) => void;
  /** Two or more photos: open them side by side. */
  onCompare?: (photoId: number) => void;
}) {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const { remaining, promptAdd } = usePhotoPicker(photos.length, onAdd);
  const hero = photos.find((p) => p.id === selectedId) ?? photos[0];
  if (!hero) return null;

  const confirmRemove = () => {
    Alert.alert('Remove photo?', 'It will be removed from this workout.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          setSelectedId(null);
          onRemove(hero.id);
        },
      },
    ]);
  };

  // One photo: add sits on the photo as a pill. Two or more: a strip to switch between them.
  const showStrip = photos.length > 1;

  return (
    <View>
      <View className="overflow-hidden bg-surface2" style={BLEED_MARGIN}>
        <Image
          source={{ uri: hero.uri }}
          style={{ width: '100%', aspectRatio: HERO_ASPECT }}
          contentFit="cover"
          recyclingKey={hero.uri}
          accessibilityLabel="Workout photo"
        />
        <Pressable
          onPress={confirmRemove}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Remove this photo"
          className="absolute right-4 top-3 h-8 w-8 items-center justify-center rounded-full bg-black/60">
          {/* Fixed white on the black/60 scrim over a photo — not a theme color. */}
          <Icon icon={X} size={16} color="#ffffff" />
        </Pressable>
        {!showStrip && remaining > 0 ? (
          <Tappable
            onPress={promptAdd}
            pressedOpacity={0.6}
            accessibilityRole="button"
            accessibilityLabel="Add another photo"
            className="absolute bottom-3 right-4 flex-row items-center gap-1 rounded-full bg-black/60 px-3 py-1.5">
            <Icon icon={Plus} size={14} color="#ffffff" />
            <Text className="text-xs font-semibold text-white">Add</Text>
          </Tappable>
        ) : null}
      </View>

      {showStrip ? (
        <View className="mt-2 flex-row items-center">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} className="flex-1">
            {photos.length > 1
              ? photos.map((p) => {
                  const selected = p.id === hero.id;
                  return (
                    <Pressable
                      key={p.id}
                      onPress={() => setSelectedId(p.id)}
                      accessibilityRole="button"
                      accessibilityLabel="Show this photo"
                      accessibilityState={{ selected }}
                      className={cn('overflow-hidden rounded-xl border-2', selected ? 'border-primary' : 'border-transparent')}>
                      <Image source={{ uri: p.uri }} style={{ width: THUMB, height: THUMB, borderRadius: 10 }} contentFit="cover" recyclingKey={p.uri} />
                    </Pressable>
                  );
                })
              : null}
            {remaining > 0 ? (
              <Tappable
                onPress={promptAdd}
                pressedOpacity={0.6}
                accessibilityRole="button"
                accessibilityLabel="Add another photo"
                className="items-center justify-center rounded-xl bg-surface2"
                style={{ width: THUMB + 4, height: THUMB + 4 }}>
                <Icon icon={Plus} size={20} color="muted-foreground" />
              </Tappable>
            ) : null}
          </ScrollView>
          {photos.length >= 2 && onCompare ? (
            <Tappable onPress={() => onCompare(hero.id)} pressedOpacity={0.6} accessibilityRole="button" accessibilityLabel="Compare photos" className="py-2 pl-3">
              <Caption className="font-medium text-primary-text">Compare</Caption>
            </Tappable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
