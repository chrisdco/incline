import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { SupabaseClient } from '@supabase/supabase-js';

import { cropTo, MEDIA_BUCKET, MEDIA_KINDS, MEDIA_SHAPE, parseMyMedia, photoPath, type MediaKind } from '@/contracts/social/media';
import { getProfile } from '@/db/queries/profile';
import { newUuid } from '@/lib/uuid';
import { useMedia } from '@/store/media-store';
import { currentPhotoUri } from '@/sync/photo-path';

/** What sending needs, so it can be tested without a server or a camera. */
export interface MediaServer {
  call: (fn: string, args: Record<string, unknown>) => Promise<unknown>;
  upload: (kind: MediaKind, uri: string, path: string) => Promise<void>;
  remove: (paths: string[]) => Promise<unknown>;
}
export interface MediaPhone {
  exists: (uri: string) => boolean;
  /** What the phone itself shows, picked before photos went online. */
  own: () => Promise<Record<MediaKind, string | null>>;
}

/** Also asked now and then without a change: another phone may have changed it. */
const ASK_AGAIN_MS = 10 * 60_000;
let running: { key: string; done: Promise<void> } | null = null;

/** One at a time per account. A pick made meanwhile goes with the same run. */
export function sendMedia(userId: string, server: MediaServer, phone: MediaPhone = thisPhone): Promise<void> {
  const key = `${userId}:${useMedia.getState().wipes}`;
  if (running?.key === key) return running.done;
  const done = drain(userId, server, phone).finally(() => {
    if (running?.done === done) running = null;
  });
  running = { key, done };
  return done;
}

async function drain(userId: string, server: MediaServer, phone: MediaPhone): Promise<void> {
  const { wipes } = useMedia.getState();
  /** Null once the account was left: nothing of one person ends up with another. */
  const mine = () => {
    const s = useMedia.getState();
    return s.wipes === wipes && (s.userId === null || s.userId === userId) ? s : null;
  };
  const start = mine();
  if (!start) return;
  if (!start.online || !start.adopted || Date.now() - start.askedAt > ASK_AGAIN_MS) {
    const online = parseMyMedia(await server.call('media_mine', {}));
    if (!online || !mine()) return;
    useMedia.getState().answered(userId, online);
    if (!start.adopted) {
      const own = await phone.own();
      const now = mine();
      if (!now) return;
      for (const kind of MEDIA_KINDS) {
        const uri = own[kind];
        if (uri && !online[kind] && now.wanted[kind] === undefined && phone.exists(uri)) now.want(userId, kind, uri);
      }
      now.adopt();
    }
  }
  for (;;) {
    const s = mine();
    const kind = s && MEDIA_KINDS.find((k) => s.wanted[k] !== undefined);
    if (!s || !kind) return;
    const uri = s.wanted[kind] ?? null;
    if (uri && !phone.exists(uri)) {
      s.forget(kind, uri);
      continue;
    }
    const id = uri ? newUuid() : null;
    if (uri && id) await server.upload(kind, uri, photoPath(id));
    if (!mine()) return;
    const left = await server.call('media_set', { p_kind: kind, p_name: id });
    if (!Array.isArray(left)) throw new Error('media_refused');
    mine()?.done(kind, uri, id);
    // Best effort: what stays behind is named again next time.
    if (left.length) await server.remove(left as string[]).catch(() => null);
  }
}

const thisPhone: MediaPhone = {
  exists: (uri) => {
    try {
      return new File(currentPhotoUri(uri)).exists;
    } catch {
      return false;
    }
  },
  own: async () => {
    const p = await getProfile();
    return { avatar: p.avatarUrl, banner: p.bannerUrl };
  },
};

/** Cropped and written anew, so where and when it was taken stays on the phone. */
async function prepare(kind: MediaKind, uri: string): Promise<ArrayBuffer> {
  const whole = await ImageManipulator.manipulate(currentPhotoUri(uri)).renderAsync();
  const crop = cropTo(kind, whole.width, whole.height);
  const context = ImageManipulator.manipulate(whole).crop(crop);
  if (crop.width > MEDIA_SHAPE[kind].width) context.resize({ width: MEDIA_SHAPE[kind].width });
  const saved = await (await context.renderAsync()).saveAsync({ compress: 0.75, format: SaveFormat.JPEG });
  return new File(saved.uri).arrayBuffer();
}

export function mediaServer(client: SupabaseClient): MediaServer {
  const store = client.storage.from(MEDIA_BUCKET);
  return {
    call: async (fn, args) => {
      const { data, error } = await client.rpc(fn, args);
      if (error) throw new Error('failed');
      return data;
    },
    upload: async (kind, uri, path) => {
      const { error } = await store.upload(path, await prepare(kind, uri), { contentType: 'image/jpeg', cacheControl: '31536000' });
      if (error) throw error;
    },
    remove: (paths) => store.remove(paths),
  };
}
