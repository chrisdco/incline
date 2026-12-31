/**
 * Profile photo and banner online (supabase/social-media.sql). A file is a
 * random id and nothing else, so a name never says whose it is.
 */
export const MEDIA_KINDS = ['avatar', 'banner'] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];
export type MyMedia = Record<MediaKind, string | null>;

export const MEDIA_BUCKET = 'profile-media';
/** What is sent: small enough for a list, sharp enough for a profile. Width over height, longest width. */
export const MEDIA_SHAPE: Record<MediaKind, { ratio: number; width: number }> = {
  avatar: { ratio: 1, width: 512 },
  banner: { ratio: 3, width: 1500 },
};

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
/** Goes into an address, so anything but an id is no photo. */
export const parsePhoto = (v: unknown): string | null => (typeof v === 'string' && ID.test(v) ? v : null);
export const photoPath = (id: string) => `${id}.jpg`;

/** null: not an answer. */
export function parseMyMedia(v: unknown): MyMedia | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  return { avatar: parsePhoto(o.avatar), banner: parsePhoto(o.banner) };
}

/** `media_mine`: also which kinds were ever online (removed and taken down count), and whether others can see me. */
export function parseMediaAnswer(v: unknown): { online: MyMedia; known: MediaKind[]; on: boolean } | null {
  const online = parseMyMedia(v);
  if (!online) return null;
  const o = v as Record<string, unknown>;
  const said = Array.isArray(o.known) ? o.known : [];
  return { online, known: MEDIA_KINDS.filter((k) => online[k] || said.includes(k)), on: o.on !== false };
}

/** The part of a picture that is kept: the middle, in the right shape. */
export function cropTo(kind: MediaKind, width: number, height: number) {
  const { ratio } = MEDIA_SHAPE[kind];
  const w = Math.min(width, Math.round(height * ratio));
  const h = Math.min(height, Math.round(w / ratio));
  return { originX: Math.floor((width - w) / 2), originY: Math.floor((height - h) / 2), width: w, height: h };
}
