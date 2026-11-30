import { cacheDirectory, deleteAsync, documentDirectory, getInfoAsync, readDirectoryAsync, writeAsStringAsync } from 'expo-file-system/legacy';

/** view-shot tmpfiles and saveSharePng copies; both land in the cache dir. */
const SHARE_TEMP = /^(ReactNative-snapshot-image\d+\.png|\d+-incline-[\w-]+\.png)$/;
const SHARE_TEMP_MAX_AGE_S = 24 * 60 * 60;

/**
 * Delete share PNGs older than a day. Not right after sharing: the receiving
 * app may still be reading the file. Runs once per app open; best effort.
 */
export async function sweepShareTemp(nowS = Date.now() / 1000): Promise<number> {
  if (!cacheDirectory) return 0;
  let removed = 0;
  try {
    for (const name of await readDirectoryAsync(cacheDirectory)) {
      if (!SHARE_TEMP.test(name)) continue;
      const uri = `${cacheDirectory}${name}`;
      const info = await getInfoAsync(uri);
      if (!info.exists || nowS - info.modificationTime < SHARE_TEMP_MAX_AGE_S) continue;
      await deleteAsync(uri, { idempotent: true });
      removed++;
    }
  } catch {
    // Cache dir unreadable: nothing to do; the OS clears it under pressure anyway.
  }
  return removed;
}

const GIF_CACHE_MARKER = 'image-cache-thumbs-v1';

/**
 * Once per install: drop the image disk cache that list rows filled with full
 * GIFs before they switched to stills. Detail screens re-fetch their one GIF.
 * The marker lives in documents (not cache) so clearing never repeats.
 */
export async function clearLegacyGifCacheOnce(clear: () => Promise<boolean>): Promise<void> {
  if (!documentDirectory) return;
  const marker = `${documentDirectory}${GIF_CACHE_MARKER}`;
  try {
    if ((await getInfoAsync(marker)).exists) return;
    await clear();
    await writeAsStringAsync(marker, '1');
  } catch {
    // Best effort; next open tries again.
  }
}
