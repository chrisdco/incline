import { beforeEach, describe, expect, it, vi } from 'vitest';

import { cropTo, parseMediaAnswer, parseMyMedia, parsePhoto } from '@/contracts/social/media';
import { sendMedia, type MediaPhone, type MediaServer } from '@/lib/profile-media-outbox';
import { mediaWaiting, useMedia } from '@/store/media-store';

vi.mock('@/db/kv', () => ({ kvStorage: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } }));
vi.mock('expo-crypto', async () => ({ randomUUID: (await import('node:crypto')).randomUUID }));
vi.mock('expo-file-system', () => ({ File: class {} }));
vi.mock('expo-file-system/legacy', () => ({ documentDirectory: 'file:///now/' }));
vi.mock('expo-image-manipulator', () => ({ ImageManipulator: {}, SaveFormat: {} }));
vi.mock('@/db/queries/profile', () => ({ getProfile: async () => ({ avatarUrl: null, bannerUrl: null }) }));

const OLD = '3f2b8c1e-0000-4000-8000-000000000001';
function world(online: { avatar: string | null; banner: string | null } = { avatar: null, banner: null }) {
  const state = { online: { ...online }, known: [] as string[], on: false, uploads: [] as string[], removed: [] as string[], paths: [] as string[], fail: false, failSet: false, during: null as (() => void) | null };
  const server: MediaServer = {
    call: async (fn, args) => {
      if (state.fail) throw new Error('offline');
      if (fn === 'media_mine') return { ...state.online, known: state.known, on: state.on };
      if (state.failSet) throw new Error('offline');
      const kind = args.p_kind as 'avatar' | 'banner';
      const old = state.online[kind];
      state.online[kind] = args.p_name as string | null;
      state.known.push(kind);
      return old ? [`${old}.jpg`] : [];
    },
    upload: async (path, picture) => {
      state.paths.push(path);
      state.uploads.push(new TextDecoder().decode(picture));
      state.during?.();
      state.during = null;
    },
    remove: async (paths) => state.removed.push(...paths),
  };
  return { state, server };
}
const phone = (own: { avatar?: string; banner?: string } = {}, gone: string[] = []): MediaPhone => ({
  exists: (uri) => !gone.includes(uri),
  own: async () => ({ avatar: own.avatar ?? null, banner: own.banner ?? null }),
  prepare: async (_, uri) => {
    if (uri.startsWith('broken')) throw new Error('not a picture');
    return new TextEncoder().encode(uri).buffer as ArrayBuffer;
  },
});
let picks = 0;
const want = (uri: string | null, kind: 'avatar' | 'banner' = 'avatar') => useMedia.getState().want('u', kind, uri, uri && `3f2b8c1e-0000-4000-8000-1${String(++picks).padStart(11, '0')}`);

describe('profile photo online', () => {
  beforeEach(() => useMedia.getState().clear());

  it('waits offline, then goes, and the one it replaces is removed', async () => {
    const { state, server } = world({ avatar: OLD, banner: null });
    want('new.jpg');
    state.fail = true;
    await expect(sendMedia('u', server, phone())).rejects.toThrow();
    expect(useMedia.getState().wanted.avatar?.uri).toBe('new.jpg');
    state.fail = false;
    await sendMedia('u', server, phone());
    expect(state.uploads).toEqual(['new.jpg']);
    expect(state.removed).toEqual([`${OLD}.jpg`]);
    expect(useMedia.getState()).toMatchObject({ wanted: {}, here: { avatar: { uri: 'new.jpg', id: state.online.avatar } }, online: { avatar: state.online.avatar } });
  });
  it('changed while the first one uploads: only the last stays online', async () => {
    const { state, server } = world();
    want('one.jpg');
    state.during = () => want('two.jpg');
    await sendMedia('u', server, phone());
    expect(state.uploads).toEqual(['one.jpg', 'two.jpg']);
    expect(state.removed).toHaveLength(1);
    expect(useMedia.getState().here.avatar?.uri).toBe('two.jpg');
  });
  it('removed is gone online too', async () => {
    const { state, server } = world({ avatar: OLD, banner: null });
    want(null);
    await sendMedia('u', server, phone());
    expect(state.online.avatar).toBeNull();
    expect(state.removed).toEqual([`${OLD}.jpg`]);
  });
  it('a photo from before this goes online once, and never over one that is there or was taken down', async () => {
    const { state, server } = world({ avatar: null, banner: OLD });
    await sendMedia('u', server, phone({ avatar: 'mine.jpg', banner: 'b.jpg' }));
    expect(state.uploads).toEqual(['mine.jpg']);
    state.online.avatar = null;
    useMedia.setState({ askedAt: 0 });
    await sendMedia('u', server, phone({ avatar: 'mine.jpg' }));
    expect(state.uploads).toEqual(['mine.jpg']);
    expect(useMedia.getState().online?.avatar).toBeNull();
  });
  it('already seen by others: a photo from before this stays mine alone until I say so', async () => {
    const { state, server } = world();
    state.on = true;
    await sendMedia('u', server, phone({ avatar: 'mine.jpg' }));
    expect(state.uploads).toEqual([]);
    expect(useMedia.getState().onlyHere).toEqual({ avatar: 'mine.jpg' });
    want('mine.jpg');
    await sendMedia('u', server, phone({ avatar: 'mine.jpg' }));
    expect(state.uploads).toEqual(['mine.jpg']);
    expect(useMedia.getState().onlyHere).toEqual({});
  });
  it('removed on one phone: another one with an old copy does not put it back', async () => {
    const { state, server } = world();
    state.known = ['banner'];
    await sendMedia('u', server, phone({ banner: 'old.jpg' }));
    expect(state.uploads).toEqual([]);
    expect(useMedia.getState().onlyHere).toEqual({});
  });
  it('one that cannot be read does not hold back the other, and waits for nothing', async () => {
    const { state, server } = world();
    want('broken.jpg');
    want('b.jpg', 'banner');
    await sendMedia('u', server, phone());
    expect(state.uploads).toEqual(['b.jpg']);
    expect(useMedia.getState().wanted.avatar?.broken).toBe(true);
    expect(mediaWaiting(useMedia.getState().wanted)).toBe(0);
  });
  it('every try uses the same file name, so tries leave nothing behind', async () => {
    const { state, server } = world();
    want('a.jpg');
    state.failSet = true;
    await expect(sendMedia('u', server, phone())).rejects.toThrow();
    await expect(sendMedia('u', server, phone())).rejects.toThrow();
    state.failSet = false;
    await sendMedia('u', server, phone());
    expect(new Set(state.paths).size).toBe(1);
    expect(`${state.online.avatar}.jpg`).toBe(state.paths[0]);
  });
  it('an upload that never answers is given up, and the next try goes', async () => {
    vi.useFakeTimers();
    const { state, server } = world();
    want('a.jpg');
    const stuck = expect(sendMedia('u', { ...server, upload: () => new Promise(() => {}) }, phone())).rejects.toThrow('timeout');
    await vi.advanceTimersByTimeAsync(61_000);
    await stuck;
    vi.useRealTimers();
    await sendMedia('u', server, phone());
    expect(state.uploads).toEqual(['a.jpg']);
  });
  it('a path from another phone is not a photo here', async () => {
    const { state, server } = world();
    await sendMedia('u', server, phone({ avatar: 'theirs.jpg' }, ['theirs.jpg']));
    expect(state.uploads).toEqual([]);
  });
  it('signing out while it uploads leaves nothing behind for the next person', async () => {
    const { state, server } = world();
    want('one.jpg');
    state.during = () => useMedia.getState().clear();
    await sendMedia('u', server, phone());
    expect(state.online.avatar).toBeNull();
    expect(useMedia.getState().here).toEqual({});
  });
});

it('a photo is an id and nothing else', () => {
  expect(parsePhoto(OLD)).toBe(OLD);
  expect([parsePhoto('../x'), parsePhoto(`${OLD}/../a`), parsePhoto(7)]).toEqual([null, null, null]);
  expect(parseMyMedia(null)).toBeNull();
  expect(parseMyMedia({ avatar: OLD })).toEqual({ avatar: OLD, banner: null });
  // Unclear reads as the careful one: others may see me.
  expect(parseMediaAnswer({ avatar: OLD, known: ['banner', 'x'] })).toEqual({ online: { avatar: OLD, banner: null }, known: ['avatar', 'banner'], on: true });
});
it('keeps the middle in the right shape, and never asks for more than there is', () => {
  expect(cropTo('avatar', 400, 300)).toEqual({ originX: 50, originY: 0, width: 300, height: 300 });
  expect(cropTo('banner', 1200, 1600)).toEqual({ originX: 0, originY: 600, width: 1200, height: 400 });
  expect(cropTo('banner', 3000, 500)).toEqual({ originX: 750, originY: 0, width: 1500, height: 500 });
});
