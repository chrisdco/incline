import { memo } from 'react';
import { View } from 'react-native';
import Body from 'react-native-body-highlighter';
import { Dumbbell } from 'lucide-react-native';

import { Icon } from '@/components/common/icon';
import { bodyPartsForMuscles, withRestingFill } from '@/lib/muscle-body-map';
import { muscleThumbView } from '@/lib/muscle-thumb';
import { useThemeHex } from '@/lib/theme';
import type { MuscleGroup } from '@/db/types';

/** Tile side in points. */
const SIZE = 48;
/** The figure is 724 × 1448 units, drawn 200 × 400 points at scale 1. */
const SCALE = 0.32;
const PT_PER_UNIT = (200 * SCALE) / 724;
/** Centre of each window, in figure units: chest height, and mid-thigh to calf. */
const CENTRE_Y = { upper: 500, lower: 960 } as const;

/**
 * A routine's muscles as a small square: the body figure cropped to the
 * quarter that says the most (Nodge reference, docs/design/REFERENCES.md).
 * Decorative: the row's words carry the meaning for screen readers.
 */
export const MuscleThumb = memo(function MuscleThumb({ muscles }: { muscles: readonly MuscleGroup[] }) {
  const theme = useThemeHex();
  const view = muscleThumbView(muscles);
  return (
    <View
      className="items-center justify-center overflow-hidden rounded-xl bg-card"
      style={{ width: SIZE, height: SIZE }}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      {view ? (
        <View
          style={{
            position: 'absolute',
            left: SIZE / 2 - 362 * PT_PER_UNIT,
            top: SIZE / 2 - CENTRE_Y[view.half] * PT_PER_UNIT,
          }}>
          <Body
            data={withRestingFill(bodyPartsForMuscles([...muscles]).map((p) => ({ ...p, color: theme.primary })), theme.muted)}
            side={view.side}
            gender="male"
            scale={SCALE}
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
