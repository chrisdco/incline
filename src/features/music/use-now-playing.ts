import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { hasMusicAccess, mediaSession, type NowPlaying } from './native';
import { PAUSED_GRACE_MS, shouldShowMusicBar } from './visibility';

export interface NowPlayingState {
  /** The track to show, or null when the bar should be hidden. */
  track: NowPlaying | null;
  play: () => void;
  pause: () => void;
  next: () => void;
  previous: () => void;
}

const controls = {
  play: () => mediaSession?.play(),
  pause: () => mediaSession?.pause(),
  next: () => mediaSession?.next(),
  previous: () => mediaSession?.previous(),
};

/**
 * The phone's active media session while `enabled` (the Settings toggle).
 *
 * Watches only while mounted and enabled: the native side registers its
 * session listener on the first subscription and drops it on the last.
 * Access can change behind our back (granted, or revoked in system settings),
 * so each return to the foreground re-attaches; a revoked grant reads as
 * nothing playing and the bar hides.
 */
export function useNowPlaying(enabled: boolean): NowPlayingState {
  const [np, setNp] = useState<NowPlaying | null>(null);
  const [lastPlayingAt, setLastPlayingAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const mod = mediaSession;
    // Disabled: `track` below is gated on `enabled`, so a stale np never shows.
    if (!enabled || !mod) return;
    const apply = (next: NowPlaying | null) => {
      const at = Date.now();
      setNp(next);
      setNow(at);
      if (next && (next.state === 'playing' || next.state === 'buffering')) setLastPlayingAt(at);
    };
    const sub = mod.addListener('onChange', (e) => apply(e.nowPlaying));
    apply(hasMusicAccess() ? mod.getNowPlaying() : null);
    const appState = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      mod.refresh();
      if (!hasMusicAccess()) apply(null);
    });
    return () => {
      sub.remove();
      appState.remove();
    };
  }, [enabled]);

  // One timeout to hide a paused bar when its grace runs out (no polling).
  const pausedUntil = np?.state === 'paused' && lastPlayingAt != null ? lastPlayingAt + PAUSED_GRACE_MS : null;
  useEffect(() => {
    if (pausedUntil == null) return;
    const t = setTimeout(() => setNow(Date.now()), Math.max(0, pausedUntil - Date.now()) + 50);
    return () => clearTimeout(t);
  }, [pausedUntil]);

  const track = enabled && shouldShowMusicBar(np, lastPlayingAt, now) ? np : null;
  return { track, ...controls };
}
