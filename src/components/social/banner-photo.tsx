import { useState } from 'react';
import { Image } from 'expo-image';

import type { Photo } from '@/lib/profile-media';

/** Fills its box, and leaves it as it is when the picture can't be drawn. */
export function BannerPhoto({ photo }: { photo: Pick<Photo, 'uri' | 'version' | 'onError'> }) {
  const [broken, setBroken] = useState<string | null>(null);
  const shown = `${photo.version}:${photo.uri}`;
  if (!photo.uri || broken === shown) return null;
  return (
    <Image
      source={{ uri: photo.uri }}
      contentFit="cover"
      transition={150}
      cachePolicy="memory-disk"
      accessibilityIgnoresInvertColors
      onError={() => {
        setBroken(shown);
        photo.onError();
      }}
      style={{ width: '100%', height: '100%' }}
    />
  );
}
