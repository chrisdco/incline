import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { ASK_IMAGE_QUALITY, fitImage, isImageDataUrl } from '@/contracts/ai/images';

/**
 * Photos in Ask, on the phone (src/contracts/ai/images.ts). A picked or taken
 * photo is downscaled to a small JPEG; `dataUrl` goes to the model with that
 * one question, and `uri` (a cache file) is what the thread shows later.
 */
export interface AskImage {
  uri: string;
  width: number;
  height: number;
  dataUrl: string;
}

export type PickResult = { ok: true; image: AskImage } | { ok: false; reason: 'cancelled' | 'permission' | 'failed' };

export async function pickAskImage(source: 'library' | 'camera'): Promise<PickResult> {
  try {
    const perm = source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return { ok: false, reason: 'permission' };
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, allowsEditing: false, exif: false };
    const res = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    const asset = res.canceled ? null : res.assets?.[0];
    if (!asset) return { ok: false, reason: 'cancelled' };
    const size = fitImage(asset.width || 1024, asset.height || 1024);
    const ctx = ImageManipulator.manipulate(asset.uri);
    ctx.resize(size);
    const rendered = await ctx.renderAsync();
    // Re-encoding drops EXIF (location, camera) along the way.
    const saved = await rendered.saveAsync({ compress: ASK_IMAGE_QUALITY, format: SaveFormat.JPEG, base64: true });
    const dataUrl = `data:image/jpeg;base64,${saved.base64 ?? ''}`;
    if (!isImageDataUrl(dataUrl)) return { ok: false, reason: 'failed' };
    return { ok: true, image: { uri: saved.uri, width: saved.width, height: saved.height, dataUrl } };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** The Ask screen picks a photo, then opens a new thread: the thread takes it from here once. */
const handoff = new Map<string, AskImage>();
export function handOffAskImage(threadUuid: string, image: AskImage): void {
  handoff.set(threadUuid, image);
}
export function takeAskImage(threadUuid: string): AskImage | null {
  const image = handoff.get(threadUuid) ?? null;
  handoff.delete(threadUuid);
  return image;
}
