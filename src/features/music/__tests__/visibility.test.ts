import { describe, expect, it } from 'vitest';

import type { NowPlaying } from '../native';
import { lastPlayingAfter, PAUSED_GRACE_MS, shouldShowMusicBar } from '../visibility';

const track = (state: NowPlaying['state']): NowPlaying => ({
  title: 'Song',
  artist: 'Artist',
  state,
  packageName: 'com.spotify.music',
  artworkUri: null,
  canSkipNext: true,
  canSkipPrevious: true,
});

describe('shouldShowMusicBar', () => {
  const now = 1_000_000_000;

  it('hides when nothing is playing', () => {
    expect(shouldShowMusicBar(null, now, now)).toBe(false);
  });

  it('shows while playing or buffering', () => {
    expect(shouldShowMusicBar(track('playing'), null, now)).toBe(true);
    expect(shouldShowMusicBar(track('buffering'), null, now)).toBe(true);
  });

  it('keeps a recently paused track so it can be resumed', () => {
    expect(shouldShowMusicBar(track('paused'), now - 60_000, now)).toBe(true);
  });

  it('hides a paused track after the grace period', () => {
    expect(shouldShowMusicBar(track('paused'), now - PAUSED_GRACE_MS, now)).toBe(false);
  });

  it('hides a session that was only ever paused (left over from yesterday)', () => {
    expect(shouldShowMusicBar(track('paused'), null, now)).toBe(false);
  });

  it('hides stopped and errored sessions at once', () => {
    expect(shouldShowMusicBar(track('stopped'), now, now)).toBe(false);
    expect(shouldShowMusicBar(track('error'), now, now)).toBe(false);
    expect(shouldShowMusicBar(track('none'), now, now)).toBe(false);
  });
});

describe('lastPlayingAfter', () => {
  const at = 2_000_000_000;

  it('is now while playing', () => {
    expect(lastPlayingAfter(track('playing'), null, at)).toBe(at);
  });

  it('dates a first-seen pause from when the player paused (reopened app)', () => {
    const paused = { ...track('paused'), stateAgeMs: 90_000 };
    expect(lastPlayingAfter(paused, null, at)).toBe(at - 90_000);
    expect(shouldShowMusicBar(paused, at - 90_000, at)).toBe(true);
  });

  it('keeps what it saw over the player clock, and old pauses stay hidden', () => {
    expect(lastPlayingAfter({ ...track('paused'), stateAgeMs: 5 }, at - 1000, at)).toBe(at - 1000);
    const stale = { ...track('paused'), stateAgeMs: PAUSED_GRACE_MS + 1 };
    expect(shouldShowMusicBar(stale, lastPlayingAfter(stale, null, at), at)).toBe(false);
  });

  it('stays unknown when the player gives no time', () => {
    expect(lastPlayingAfter(track('paused'), null, at)).toBeNull();
  });
});
