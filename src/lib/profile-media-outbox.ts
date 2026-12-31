import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { SupabaseClient } from '@supabase/supabase-js';

import { cropTo, MEDIA_BUCKET, MEDIA_KINDS, MEDIA_SHAPE, parseMediaAnswer, photoPath, type MediaKind } from '@/contracts/social/media';
import { getProfile } from '@/db/queries/profile';
import { newUuid } from '@/lib/uuid';
import { useMedia } from '@/store/media-store';
import { currentPhotoUri } from '@/sync/photo-path';

/** What sending needs, so it can be tested without a server or a camera. */
export interface MediaServer {
  call: (fn: string, args: Record<string, unknown>) => Promise<unknown>;
  /** One that is there already under this name is fine: an earlier try whose answer never came. */
  upload: (path: string, picture: ArrayBuffer) => Promise<void>;
  remove: (paths: string[]) => Promise<unknown>;
}
export interface MediaPhone {
  exists: (uri: string) => boolean;
  /** What the phone itself shows, maybe picked before photos went online. */
  own: () => Promise<Record<MediaKind, string | null>>;
  /** Throws when the file can't be read as a picture. */
  prepare: (kind: MediaKind, uri: string) => Promise<ArrayBuffer>;
}

/** Also asked now and then without a change: another phone may have changed it. */
const ASK_AGAIN_MS = 10 * 60_000;
const PATIENCE_MS = 20_000;
const UPLOAD_PATIENCE_MS = 60_000;
let running: { key: string; done: Promise<void> } | null = null;

/** A request that never answers must not hold back every later one. */
function within<T>(ms: number, answer: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, no) => {
    timer = setTimeout(() => no(new Error('timeout')), ms);
  });
  return Promise.race([answer, late]).finally(() => clearTimeout(timer));
}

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
  if (!start.online || Date.now() - start.askedAt > ASK_AGAIN_MS) {
    const answer = parseMediaAnswer(await within(PATIENCE_MS, server.call('media_mine', {})));
    if (!answer) return;
    const own = await phone.own();
    // Never online, on any phone, and not taken off or down either: from before photos went online.
    const old = MEDIA_KINDS.flatMap((kind) => {
      const uri = own[kind];
      return uri && !answer.known.includes(kind) && !mine()?.wanted[kind] && phone.exists(uri) ? [[kind, uri] as const] : [];
    });
    const now = mine();
    if (!now) return;
    now.answered(userId, answer.online, answer.on ? Object.fromEntries(old) : {});
    // Nobody sees me yet, and turning Friends on says that a photo is shown.
    if (!answer.on) for (const [kind, uri] of old) now.want(userId, kind, uri, newUuid());
  }
  let failed: unknown = null;
  // One that fails doesn't hold back the other.
  for (const kind of MEDIA_KINDS) await sendKind(kind).catch((e: unknown) => (failed = e));
  if (failed) throw failed;

  async function sendKind(kind: MediaKind): Promise<void> {
    for (;;) {
      const s = mine();
      const pick = s?.wanted[kind];
      if (!s || !pick || pick.broken) return;
      if (pick.uri && pick.id) {
        if (!phone.exists(pick.uri)) {
          s.forget(kind, pick);
          continue;
        }
        const picture = await phone.prepare(kind, pick.uri).catch(() => null);
        if (!picture) {
          mine()?.spoil(kind, pick);
          continue;
        }
        if (!mine()) return;
        await within(UPLOAD_PATIENCE_MS, server.upload(photoPath(pick.id), picture));
        if (!mine()) return;
      }
      const left = await within(PATIENCE_MS, server.call('media_set', { p_kind: kind, p_name: pick.id }));
      if (!Array.isArray(left)) throw new Error('media_refused');
      mine()?.done(kind, pick);
      // Best effort: what stays behind is named again next time.
      if (left.length) await within(PATIENCE_MS, server.remove(left as string[])).catch(() => null);
    }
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
  /** Cropped and written anew, so where and when it was taken stays on the phone. */
  prepare: async (kind, uri) => {
    const whole = await ImageManipulator.manipulate(currentPhotoUri(uri)).renderAsync();
    const crop = cropTo(kind, whole.width, whole.height);
    const context = ImageManipulator.manipulate(whole).crop(crop);
    if (crop.width > MEDIA_SHAPE[kind].width) context.resize({ width: MEDIA_SHAPE[kind].width });
    const saved = await (await context.renderAsync()).saveAsync({ compress: 0.75, format: SaveFormat.JPEG });
    const file = new File(saved.uri);
    const picture = await file.arrayBuffer();
    file.delete();
    return picture;
  },
};

export function mediaServer(client: SupabaseClient): MediaServer {
  const store = client.storage.from(MEDIA_BUCKET);
  return {
    call: async (fn, args) => {
      const { data, error } = await client.rpc(fn, args);
      if (error) throw new Error('failed');
      return data;
    },
    upload: async (path, picture) => {
      const { error } = await store.upload(path, picture, { contentType: 'image/jpeg', cacheControl: '31536000' });
      // Not mine under that name? Then media_set refuses it.
      if (error && !/exist|duplicate/i.test(error.message)) throw error;
    },
    remove: (paths) => store.remove(paths),
  };
}
