import { Image } from 'expo-image';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { useAppAuth } from '@/auth/use-app-auth';
import { MEDIA_BUCKET, photoPath, type MediaKind } from '@/contracts/social/media';
import type { UserProfile } from '@/db/types';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/env';
import { mediaServer, sendMedia } from '@/lib/profile-media-outbox';
import { newUuid } from '@/lib/uuid';
import { mediaWaiting, useMedia } from '@/store/media-store';
import { currentPhotoUri } from '@/sync/photo-path';
import { getAuthedSupabase, supabaseToken } from '@/sync/supabase-auth';

/** A walk draws its own faces: there is no server to load them from. */
const walkPhoto = (id: string) => (globalThis as { walkPhoto?: (id: string) => string }).walkPhoto?.(id);
const TRY_AGAIN_MS = 30_000;

/** Draw it with expo-image and nothing else: only that reads the cache the picture was put in. */
export interface Photo {
  uri: string | null;
  /** Changes when it was fetched again: as `key`, one that failed gets another chance. */
  version: number;
  /** It didn't draw after all: the phone may have thrown it out of its cache. */
  onError: () => void;
}

/**
 * Someone's photo as an address that shows, or null while it isn't there. The
 * files are private, so it is fetched once with my sign-in into the picture
 * cache and drawn from there: also offline, and once for all rows that show it.
 */
export function usePhoto(id: string | null | undefined): Photo {
  const { userId, getToken } = useAppAuth();
  const client = useQueryClient();
  const queryKey = ['photo', userId, id];
  const { data, dataUpdatedAt } = useQuery({
    queryKey,
    enabled: !!id && !!userId,
    staleTime: Infinity,
    retry: 1,
    // Opened without a connection: it comes when there is one. Not forever, or a file that is gone is asked for all day.
    refetchInterval: (q) => (q.state.status === 'error' && q.state.errorUpdateCount < 20 ? TRY_AGAIN_MS : false),
    queryFn: async () => {
      const drawn = walkPhoto(id!);
      if (drawn) return drawn;
      const uri = `${SUPABASE_URL}/storage/v1/object/authenticated/${MEDIA_BUCKET}/${photoPath(id!)}`;
      if (await Image.getCachePathAsync(uri)) return uri;
      const token = await supabaseToken(getToken);
      if (!token) throw new Error('signed_out');
      const ok = await Image.prefetch(uri, { cachePolicy: 'memory-disk', headers: { Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY ?? '' } });
      if (!ok) throw new Error('failed');
      return uri;
    },
  });
  return {
    uri: id ? (data ?? null) : null,
    version: dataUpdatedAt,
    onError: () => {
      if (id && Date.now() - dataUpdatedAt > TRY_AGAIN_MS) void client.invalidateQueries({ queryKey, exact: true });
    },
  };
}

export type MyPhoto = Photo & {
  /** `waiting`: picked, not online yet. `onlyHere`: others don't see it until I say so. `broken`: can't be read. */
  state: 'fine' | 'waiting' | 'onlyHere' | 'broken';
};

/** Mine: what I picked last, at once; else the file this phone sent; else the one online. */
export function useMyPhotos(profile: Pick<UserProfile, 'avatarUrl' | 'bannerUrl'> | null | undefined): Record<MediaKind, MyPhoto> {
  const { userId } = useAppAuth();
  const s = useMedia();
  const mine = s.userId !== null && s.userId === userId;
  const pick = (kind: MediaKind, local: string | null | undefined): { uri: string | null; id: string | null; state: MyPhoto['state'] } => {
    const file = (uri: string | null | undefined, state: MyPhoto['state'] = 'fine') => ({ uri: uri ? currentPhotoUri(uri) : null, id: null, state });
    // Never asked: what the phone has.
    if (!mine) return file(local);
    const wanted = s.wanted[kind];
    if (wanted) return file(wanted.uri, wanted.broken ? 'broken' : 'waiting');
    if (!s.online) return file(local);
    const id = s.online[kind];
    if (!id) return file(s.onlyHere[kind], s.onlyHere[kind] ? 'onlyHere' : 'fine');
    const here = s.here[kind];
    return here?.id === id ? file(here.uri) : { uri: null, id, state: 'fine' };
  };
  const avatar = pick('avatar', profile?.avatarUrl);
  const banner = pick('banner', profile?.bannerUrl);
  const [avatarOnline, bannerOnline] = [usePhoto(avatar.id), usePhoto(banner.id)];
  return {
    avatar: { ...avatarOnline, uri: avatar.uri ?? avatarOnline.uri, state: avatar.state },
    banner: { ...bannerOnline, uri: banner.uri ?? bannerOnline.uri, state: banner.state },
  };
}

/** Sends what waits now, and settles when it is there or didn't work. */
export function useSendPhotos(): () => Promise<void> {
  const { userId, getToken } = useAppAuth();
  return async () => {
    if (!userId || !mediaWaiting(useMedia.getState().wanted)) return;
    await getAuthedSupabase(getToken)
      .then((client) => (client ? sendMedia(userId, mediaServer(client)) : undefined))
      .catch(() => undefined);
  };
}

/** After saving a new one (null: none) in the profile. Offline is fine: it goes with the next sync. */
export function usePutOnline() {
  const { userId } = useAppAuth();
  const send = useSendPhotos();
  return (kind: MediaKind, uri: string | null) => {
    if (!userId) return;
    useMedia.getState().want(userId, kind, uri, uri ? newUuid() : null);
    void send();
  };
}
