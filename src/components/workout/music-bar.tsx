import { View } from 'react-native';
import { Image } from 'expo-image';
import { Music, Pause, Play, SkipBack, SkipForward } from 'lucide-react-native';

import { Icon } from '@/components/common/icon';
import { Text } from '@/components/common/text';
import { Tappable } from '@/components/ui/tappable';
import { useHaptics } from '@/hooks/use-haptics';
import { useNowPlaying } from '@/features/music/use-now-playing';
import { useSettings } from '@/store/settings-store';

const ART = 40;

/**
 * Music mini-bar (Android, opt-in: Settings → During a workout → Music
 * controls). Lives in the session dock under the rest timer.
 *
 * Anatomy (reference: the system media notification and Spotify's mini
 * player; neither Hevy nor Strong has one, so it borrows from the phone):
 *
 *   ┌──────────────────────────────────────────────────────┐
 *   │ [art 40]  Title (sm, medium, 1 line)    ⏮   ⏯   ⏭   │
 *   │           Artist (xs, muted, 1 line)                 │
 *   └──────────────────────────────────────────────────────┘
 *
 * - Flat row, top divider only: it's a control strip, not a card.
 * - Art is a rounded-xl tile; no art → a surface tile with a music glyph.
 * - Controls are 44 pt icon buttons, press-dim feedback, no fills; ⏯ is
 *   foreground, skips are muted and disappear when the app can't skip.
 * - Hidden (renders nothing) when nothing plays or a pause is older than the
 *   grace period (`src/features/music/visibility.ts`). Shows and hides
 *   without motion: the dock reflows, no spring or slide.
 */
export function MusicBar() {
  const enabled = useSettings((s) => s.musicControlsEnabled);
  const { track, play, pause, next, previous } = useNowPlaying(enabled);
  const { selection } = useHaptics();
  if (!track) return null;

  const playing = track.state === 'playing' || track.state === 'buffering';
  const press = (fn: () => void) => () => {
    selection();
    fn();
  };

  return (
    <View className="flex-row items-center gap-3 border-t border-divider bg-background px-4 py-2">
      {track.artworkUri ? (
        <Image
          source={{ uri: track.artworkUri }}
          style={{ width: ART, height: ART, borderRadius: 12 }}
          contentFit="cover"
          cachePolicy="memory"
          accessibilityIgnoresInvertColors
        />
      ) : (
        <View className="h-10 w-10 items-center justify-center rounded-xl bg-surface2">
          <Icon icon={Music} size={18} color="muted-foreground" />
        </View>
      )}
      <View className="flex-1" accessible accessibilityLabel={`${playing ? 'Playing' : 'Paused'}: ${track.title}${track.artist ? ` by ${track.artist}` : ''}`}>
        <Text numberOfLines={1} className="text-sm font-medium text-foreground">
          {track.title}
        </Text>
        {track.artist ? (
          <Text numberOfLines={1} className="text-xs text-muted-foreground">
            {track.artist}
          </Text>
        ) : null}
      </View>
      {track.canSkipPrevious ? (
        <Tappable onPress={press(previous)} accessibilityRole="button" accessibilityLabel="Previous track" hitSlop={4} className="h-11 w-11 items-center justify-center">
          <Icon icon={SkipBack} size={20} color="muted-foreground" />
        </Tappable>
      ) : null}
      <Tappable
        onPress={press(playing ? pause : play)}
        accessibilityRole="button"
        accessibilityLabel={playing ? 'Pause music' : 'Play music'}
        hitSlop={4}
        className="h-11 w-11 items-center justify-center">
        <Icon icon={playing ? Pause : Play} size={24} color="foreground" />
      </Tappable>
      {track.canSkipNext ? (
        <Tappable onPress={press(next)} accessibilityRole="button" accessibilityLabel="Next track" hitSlop={4} className="h-11 w-11 items-center justify-center">
          <Icon icon={SkipForward} size={20} color="muted-foreground" />
        </Tappable>
      ) : null}
    </View>
  );
}
