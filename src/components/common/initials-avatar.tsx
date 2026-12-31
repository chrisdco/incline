import { useState } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';

import { cn } from '@/lib/cn';
import { Text } from '@/components/common/text';

// Identity palette, not theme colors: a name must keep the same avatar hue
// across accents and schemes, so the entries are fixed hex, never classes.
const COLORS = [
  '#0f8b7d',
  '#3b82f6',
  '#c2710c',
  '#dc2626',
  '#23913f',
  '#6366f1',
  '#ec4899',
  '#8b5cf6',
  '#14b8a6',
  '#f97316',
];

function colorForName(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return COLORS[Math.abs(hash) % COLORS.length];
}

/** A photo over coloured initials: they show while it loads, and stay when it can't. */
export function InitialsAvatar({
  name,
  uri,
  size = 44,
  className,
}: {
  name: string;
  uri?: string | null;
  size?: number;
  className?: string;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('') || '?';
  const bgColor = colorForName(name || 'A');

  return (
    <View
      className={cn('items-center justify-center rounded-full', className)}
      style={{ width: size, height: size, backgroundColor: bgColor }}>
      <Text className="font-semibold text-white" style={{ fontSize: size * 0.4 }}>
        {initials}
      </Text>
      {uri && uri !== broken ? (
        <Image
          source={{ uri }}
          contentFit="cover"
          transition={150}
          cachePolicy="memory-disk"
          recyclingKey={uri}
          onError={() => setBroken(uri)}
          // expo-image ignores NativeWind's rounded-* class, so the radius is
          // set inline; without it photos rendered square.
          style={{ position: 'absolute', width: size, height: size, borderRadius: size / 2 }}
        />
      ) : null}
    </View>
  );
}
