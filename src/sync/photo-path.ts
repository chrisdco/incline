import { documentDirectory } from 'expo-file-system/legacy';

const FOLDERS = ['workout-photos/', 'avatars/', 'banners/'];

/**
 * Where a stored photo is now. An iOS app update can move the app's folder, so
 * the full path saved with a photo may no longer exist; the part from the
 * photo's folder on stays the same.
 */
export function currentPhotoUri(stored: string): string {
  const at = Math.max(...FOLDERS.map((f) => stored.lastIndexOf(`/${f}`))) + 1;
  if (at < 1 || !documentDirectory || stored.startsWith('http')) return stored;
  return `${documentDirectory}${stored.slice(at)}`;
}

export function photoFileName(uri: string): string {
  return uri.slice(uri.lastIndexOf('/') + 1);
}
