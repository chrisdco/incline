import { describe, expect, it } from 'vitest';

import { afterFirstDownload } from '@/lib/first-download';

describe('afterFirstDownload', () => {
  const base = { profileReady: false, downloadNeeded: true, downloadFinished: false };
  it('opens the app when the profile is on the phone, even if the rest is still to come', () => {
    expect(afterFirstDownload({ ...base, profileReady: true })).toBe('app');
  });
  it('shows an error when the download did not finish', () => {
    expect(afterFirstDownload(base)).toBe('error');
  });
  it('shows setup when the download finished without a profile, or there is nothing to download from', () => {
    expect(afterFirstDownload({ ...base, downloadFinished: true })).toBe('setup');
    expect(afterFirstDownload({ ...base, downloadNeeded: false })).toBe('setup');
  });
});
