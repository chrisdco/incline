import { documentDirectory } from 'expo-file-system/legacy';

const FOLDER = 'workout-photos/';

/**
 * Where a stored photo is now. An iOS app update can move the app's folder, so
 * the full path saved with a photo may no longer exist; the part after
 * workout-photos/ stays the same.
 */
export function currentPhotoUri(stored: string): string {
  const at = stored.lastIndexOf(FOLDER);
  if (at < 0 || !documentDirectory || stored.startsWith('http')) return stored;
  return `${documentDirectory}${stored.slice(at)}`;
}

export function photoFileName(uri: string): string {
  return uri.slice(uri.lastIndexOf('/') + 1);
}
