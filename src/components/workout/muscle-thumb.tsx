import { memo } from 'react';
import { View } from 'react-native';
import Body from 'react-native-body-highlighter';
import { Dumbbell } from 'lucide-react-native';

import { Icon } from '@/components/common/icon';
import { bodyPartsForMuscles, withRestingFill } from '@/lib/muscle-body-map';
import { muscleThumbView } from '@/lib/muscle-thumb';
import { useThemeHex } from '@/lib/theme';
import type { MuscleGroup } from '@/db/types';

/** Tile side in points, and the figure's scale at that side. */
const SIZE = 48;
const SCALE = 0.32;
/** The figure is 724 × 1448 units, drawn 200 × 400 points at scale 1. */
const UNITS_WIDE = 724;
/** Centre of each window, in figure units: chest height, and mid-thigh to calf. */
const CENTRE_Y = { upper: 500, lower: 960 } as const;

/**
 * A routine's muscles as a small square: the body figure cropped to the
 * quarter that says the most (Nodge reference, docs/design/REFERENCES.md).
 * Decorative: the row's words carry the meaning for screen readers.
 */
export const MuscleThumb = memo(function MuscleThumb({ muscles, size = SIZE, className = 'bg-card' }: { muscles: readonly MuscleGroup[]; size?: number; className?: string }) {
  const scale = (SCALE * size) / SIZE;
  const ptPerUnit = (200 * scale) / UNITS_WIDE;
  const theme = useThemeHex();
  const view = muscleThumbView(muscles);
  return (
    <View
      className={`items-center justify-center overflow-hidden rounded-xl ${className}`}
      style={{ width: size, height: size }}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      {view ? (
        <View
          style={{
            position: 'absolute',
            left: size / 2 - 362 * ptPerUnit,
            top: size / 2 - CENTRE_Y[view.half] * ptPerUnit,
          }}>
          <Body
            data={withRestingFill(bodyPartsForMuscles([...muscles]).map((p) => ({ ...p, color: theme.primary })), theme.muted)}
            side={view.side}
            gender="male"
            scale={scale}
            border="none"
            defaultFill={theme.muted}
            colors={[theme.primary, theme.primary, theme.primary]}
          />
        </View>
      ) : (
        <Icon icon={Dumbbell} size={18} color="muted-foreground" />
      )}
    </View>
  );
});
