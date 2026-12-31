import { InitialsAvatar } from '@/components/common/initials-avatar';
import { usePhoto } from '@/lib/profile-media';

/** Someone else's face: their photo, or initials until (or unless) it loads. */
export function PersonAvatar({ name, photo, size }: { name: string; photo?: string | null; size: number }) {
  return <InitialsAvatar name={name} photo={usePhoto(photo)} size={size} />;
}
