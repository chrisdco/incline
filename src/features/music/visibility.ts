import type { NowPlaying } from './native';

/**
 * How long a paused track keeps the bar up. Long enough to pause for a set
 * and resume; short enough that a track paused yesterday (Spotify keeps its
 * session) never shows as "music" on a silent workout.
 */
export const PAUSED_GRACE_MS = 10 * 60_000;

/**
 * Whether the session screen shows the music bar.
 *
 * Shown while something plays (or buffers). After a pause it stays for
 * PAUSED_GRACE_MS from the last moment we saw it playing, so the user can
 * resume from the bar; a session that was only ever paused stays hidden.
 * Stopped, errored or missing sessions hide it at once.
 */
export function shouldShowMusicBar(np: NowPlaying | null, lastPlayingAt: number | null, now: number): boolean {
  if (!np) return false;
  if (np.state === 'playing' || np.state === 'buffering') return true;
  if (np.state !== 'paused' || lastPlayingAt == null) return false;
  return now - lastPlayingAt < PAUSED_GRACE_MS;
}

/**
 * The last moment the track was seen playing, given a new snapshot at `at`.
 * Playing (or buffering) is now. A pause seen first (Incline reopened after a
 * kill, so nothing is in memory) dates from when the player paused, so the
 * grace above still counts from the real pause, not from never.
 */
export function lastPlayingAfter(np: NowPlaying | null, prev: number | null, at: number): number | null {
  if (!np) return prev;
  if (np.state === 'playing' || np.state === 'buffering') return at;
  if (np.state === 'paused' && prev == null && np.stateAgeMs != null) return at - np.stateAgeMs;
  return prev;
}
