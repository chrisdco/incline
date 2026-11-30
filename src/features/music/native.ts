import { Platform } from 'react-native';
import { requireOptionalNativeModule, type EventSubscription } from 'expo';

/** What the phone is playing, from its active media session (Android). */
export interface NowPlaying {
  title: string;
  artist: string | null;
  state: 'playing' | 'paused' | 'buffering' | 'stopped' | 'error' | 'none';
  packageName: string;
  /** file:// JPEG in the app cache (120 px), or null when the app sends none. */
  artworkUri: string | null;
  canSkipNext: boolean;
  canSkipPrevious: boolean;
  /** Ms since the player last changed state (a pause sets it); null if it doesn't say. */
  stateAgeMs?: number | null;
}

interface InclineMediaSessionModule {
  hasAccess(): boolean;
  openAccessSettings(): void;
  getNowPlaying(): NowPlaying | null;
  refresh(): void;
  play(): void;
  pause(): void;
  next(): void;
  previous(): void;
  addListener(event: 'onChange', listener: (e: { nowPlaying: NowPlaying | null }) => void): EventSubscription;
}

/** Native name; also the What's new `nativeModule` for the music bar. */
export const MEDIA_SESSION_MODULE = 'InclineMediaSession';

/**
 * Null on iOS, web, and builds before Build 4. Every caller treats null as
 * "feature not here" and hides the setting and the bar.
 */
export const mediaSession: InclineMediaSessionModule | null =
  Platform.OS === 'android' ? requireOptionalNativeModule<InclineMediaSessionModule>(MEDIA_SESSION_MODULE) : null;

export function musicControlsSupported(): boolean {
  return mediaSession != null;
}

export function hasMusicAccess(): boolean {
  try {
    return mediaSession?.hasAccess() ?? false;
  } catch {
    return false;
  }
}

/** Opens Android's notification-access screen; false if it couldn't. */
export function openMusicAccessSettings(): boolean {
  if (!mediaSession) return false;
  try {
    mediaSession.openAccessSettings();
    return true;
  } catch {
    return false;
  }
}
