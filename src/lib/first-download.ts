/**
 * Where a sign-in goes once the first download had its turn. Setup is only for
 * someone whose download finished and brought no profile: anything less can't
 * tell a new account from one that hasn't arrived.
 */
export function afterFirstDownload(i: {
  /** The profile on this phone is filled in. */
  profileReady: boolean;
  /** There is an account to download from. */
  downloadNeeded: boolean;
  /** A download has finished on this phone since it was last cleared. */
  downloadFinished: boolean;
}): 'app' | 'setup' | 'error' {
  if (i.profileReady) return 'app';
  return i.downloadNeeded && !i.downloadFinished ? 'error' : 'setup';
}
