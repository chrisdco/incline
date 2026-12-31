import { beforeEach, describe, expect, it, vi } from 'vitest';

import { cropTo, parseMyMedia, parsePhoto } from '@/contracts/social/media';
import { sendMedia, type MediaPhone, type MediaServer } from '@/lib/profile-media-outbox';
import { useMedia } from '@/store/media-store';

vi.mock('@/db/kv', () => ({ kvStorage: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } }));
vi.mock('expo-crypto', async () => ({ randomUUID: (await import('node:crypto')).randomUUID }));
vi.mock('expo-file-system', () => ({ File: class {} }));
vi.mock('expo-file-system/legacy', () => ({ documentDirectory: 'file:///now/' }));
vi.mock('expo-image-manipulator', () => ({ ImageManipulator: {}, SaveFormat: {} }));
vi.mock('@/db/queries/profile', () => ({ getProfile: async () => ({ avatarUrl: null, bannerUrl: null }) }));

const OLD = '3f2b8c1e-0000-4000-8000-000000000001';
function world(online: { avatar: string | null; banner: string | null } = { avatar: null, banner: null }) {
  const state = { online: { ...online }, uploads: [] as string[], removed: [] as string[], fail: false, during: null as (() => void) | null };
  const server: MediaServer = {
    call: async (fn, args) => {
      if (state.fail) throw new Error('offline');
      if (fn === 'media_mine') return { ...state.online };
      const kind = args.p_kind as 'avatar' | 'banner';
      const old = state.online[kind];
      state.online[kind] = args.p_name as string | null;
      return old ? [`${old}.jpg`] : [];
    },
    upload: async (_, uri) => {
      state.uploads.push(uri);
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
});
const want = (uri: string | null) => useMedia.getState().want('u', 'avatar', uri);

describe('profile photo online', () => {
  beforeEach(() => useMedia.getState().clear());

  it('waits offline, then goes, and the one it replaces is removed', async () => {
    const { state, server } = world({ avatar: OLD, banner: null });
    want('new.jpg');
    state.fail = true;
    await expect(sendMedia('u', server, phone())).rejects.toThrow();
    expect(useMedia.getState().wanted).toEqual({ avatar: 'new.jpg' });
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
});
it('keeps the middle in the right shape, and never asks for more than there is', () => {
  expect(cropTo('avatar', 400, 300)).toEqual({ originX: 50, originY: 0, width: 300, height: 300 });
  expect(cropTo('banner', 1200, 1600)).toEqual({ originX: 0, originY: 600, width: 1200, height: 400 });
  expect(cropTo('banner', 3000, 500)).toEqual({ originX: 750, originY: 0, width: 1500, height: 500 });
});
