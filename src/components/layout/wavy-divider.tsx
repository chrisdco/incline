/**
 * A labelled break between two parts of a screen, with a thin wavy rule on
 * each side ("— Time to train —", "— Earlier —"). Lighter than a section
 * label and livelier than a hairline. Use it where the content changes
 * mood or time: a nudge on Home, the read/unread edge in the inbox, an "or"
 * between sign-in options. Not for every section: a screen gets one or two.
 *
 * Static on purpose (no motion), so it costs one small SVG per side.
 */
import { memo, useState } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Caption } from '@/components/common/text';
import { cn } from '@/lib/cn';
import { useIconColor, type IconColor } from '@/lib/icon-color';
import { WAVE_HEIGHT, wavePath } from '@/lib/wave-path';


const Wave = memo(function Wave({ color }: { color: string }) {
  const [width, setWidth] = useState(0);
  return (
    <View className="h-1.5 flex-1" onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}>
      {width > 0 ? (
        <Svg width={width} height={WAVE_HEIGHT}>
          <Path d={wavePath(width)} stroke={color} strokeOpacity={0.55} strokeWidth={1.25} fill="none" strokeLinecap="round" />
        </Svg>
      ) : null}
    </View>
  );
});

export function WavyDivider({
  label,
  tone = 'primary',
  className,
}: {
  label: string;
  /** Wave colour token; the label stays muted. */
  tone?: IconColor;
  className?: string;
}) {
  const color = useIconColor(tone);
  return (
    <View className={cn('flex-row items-center gap-3', className)} accessibilityRole="header" accessibilityLabel={label}>
      <Wave color={color} />
      <Caption className="font-medium text-muted-foreground">{label}</Caption>
      <Wave color={color} />
    </View>
  );
}
