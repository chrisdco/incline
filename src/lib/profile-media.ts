import { Image } from 'expo-image';
import { useQuery } from '@tanstack/react-query';

import { useAppAuth } from '@/auth/use-app-auth';
import { MEDIA_BUCKET, photoPath, type MediaKind } from '@/contracts/social/media';
import type { UserProfile } from '@/db/types';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/env';
import { mediaServer, sendMedia } from '@/lib/profile-media-outbox';
import { useMedia } from '@/store/media-store';
import { currentPhotoUri } from '@/sync/photo-path';
import { getAuthedSupabase, supabaseToken } from '@/sync/supabase-auth';

/** A walk draws its own faces: there is no server to load them from. */
const walkPhoto = (id: string) => (globalThis as { walkPhoto?: (id: string) => string }).walkPhoto?.(id);

/**
 * Someone's photo as an address that shows, or null while it isn't there. The
 * files are private, so it is fetched once with my sign-in into the picture
 * cache and drawn from there: also offline, and once for all rows that show it.
 */
export function usePhoto(id: string | null | undefined): string | null {
  const { userId, getToken } = useAppAuth();
  const { data } = useQuery({
    queryKey: ['photo', userId, id],
    enabled: !!id && !!userId,
    staleTime: Infinity,
    retry: 1,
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
  return id ? (data ?? null) : null;
}

/** Mine: what I picked last, at once; else the file this phone sent; else the one online. */
export function useMyPhotos(profile: Pick<UserProfile, 'avatarUrl' | 'bannerUrl'> | null | undefined): Record<MediaKind, string | null> & { waiting: Record<MediaKind, boolean> } {
  const { userId } = useAppAuth();
  const s = useMedia();
  const mine = s.userId !== null && s.userId === userId;
  const pick = (kind: MediaKind, local: string | null | undefined): { uri: string | null; id: string | null } => {
    const file = local ? currentPhotoUri(local) : null;
    if (!mine) return { uri: file, id: null };
    const wanted = s.wanted[kind];
    if (wanted !== undefined) return { uri: wanted && currentPhotoUri(wanted), id: null };
    // Never asked: what the phone has.
    if (!s.online) return { uri: file, id: null };
    const id = s.online[kind];
    const here = s.here[kind];
    return id && here?.id === id ? { uri: currentPhotoUri(here.uri), id: null } : { uri: null, id };
  };
  const avatar = pick('avatar', profile?.avatarUrl);
  const banner = pick('banner', profile?.bannerUrl);
  const [avatarOnline, bannerOnline] = [usePhoto(avatar.id), usePhoto(banner.id)];
  return {
    avatar: avatar.uri ?? avatarOnline,
    banner: banner.uri ?? bannerOnline,
    waiting: { avatar: mine && s.wanted.avatar !== undefined, banner: mine && s.wanted.banner !== undefined },
  };
}

/** After saving a new one (null: none) in the profile. Offline is fine: it goes with the next sync. */
export function usePutOnline() {
  const { userId, getToken } = useAppAuth();
  return (kind: MediaKind, uri: string | null) => {
    if (!userId) return;
    useMedia.getState().want(userId, kind, uri);
    void getAuthedSupabase(getToken)
      .then((client) => (client ? sendMedia(userId, mediaServer(client)) : null))
      .catch(() => null);
  };
}
