import { forwardRef, useId } from 'react';
import type { LucideIcon, LucideProps } from 'lucide-react-native';
import Svg, { Circle, Mask, Path, Rect } from 'react-native-svg';

/*
 * Filled tab icons for the selected tab (Android GlassTabBar), the way iOS
 * swaps house → house.fill. Lucide has no filled set, so these reuse lucide's
 * own outline geometry (house, dumbbell, chart-column, user) on its 24-unit
 * grid and fill the closed shapes: the unselected tabs stay plain lucide and
 * the pair reads as one set. Same stroke width as the outline so a filled
 * icon is not optically bigger than its neighbours.
 */

type P = LucideProps;
const stroke = (color: P['color'], strokeWidth: P['strokeWidth']) => ({
  stroke: String(color ?? 'currentColor'),
  strokeWidth: Number(strokeWidth ?? 2),
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
});

const HOUSE = 'M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z';

const HouseFill = forwardRef<Svg, P>(function HouseFill({ size = 24, color, strokeWidth, ...rest }, ref) {
  // The door is cut out of the fill (and runs through the bottom edge), like house.fill.
  const mask = `houseDoor${useId().replace(/:/g, '')}`;
  return (
    <Svg ref={ref} width={size} height={size} viewBox="0 0 24 24" fill="none" {...rest}>
      <Mask id={mask} x="0" y="0" width="24" height="24" maskUnits="userSpaceOnUse">
        <Rect x="0" y="0" width="24" height="24" fill="#fff" />
        <Rect x="10" y="13.5" width="4" height="10" rx="1" fill="#000" />
      </Mask>
      <Path d={HOUSE} fill={String(color ?? 'currentColor')} mask={`url(#${mask})`} {...stroke(color, strokeWidth)} />
    </Svg>
  );
});

const DumbbellFill = forwardRef<Svg, P>(function DumbbellFill({ size = 24, color, strokeWidth, ...rest }, ref) {
  const s = stroke(color, strokeWidth);
  const fill = String(color ?? 'currentColor');
  return (
    <Svg ref={ref} width={size} height={size} viewBox="0 0 24 24" fill="none" {...rest}>
      <Path
        d="M17.596 12.768a2 2 0 1 0 2.829-2.829l-1.768-1.767a2 2 0 0 0 2.828-2.829l-2.828-2.828a2 2 0 0 0-2.829 2.828l-1.767-1.768a2 2 0 1 0-2.829 2.829z"
        fill={fill}
        {...s}
      />
      <Path d="m2.5 21.5 1.4-1.4" {...s} />
      <Path d="m20.1 3.9 1.4-1.4" {...s} />
      <Path
        d="M5.343 21.485a2 2 0 1 0 2.829-2.828l1.767 1.768a2 2 0 1 0 2.829-2.829l-6.364-6.364a2 2 0 1 0-2.829 2.829l1.768 1.767a2 2 0 0 0-2.828 2.829z"
        fill={fill}
        {...s}
      />
      <Path d="m9.6 14.4 4.8-4.8" {...s} />
    </Svg>
  );
});

const ChartFill = forwardRef<Svg, P>(function ChartFill({ size = 24, color, strokeWidth, ...rest }, ref) {
  // chart-column with its three lines widened into solid bars (chart.bar.fill).
  const fill = String(color ?? 'currentColor');
  return (
    <Svg ref={ref} width={size} height={size} viewBox="0 0 24 24" fill="none" {...rest}>
      <Path d="M3 3v16a2 2 0 0 0 2 2h16" {...stroke(color, strokeWidth)} />
      <Rect x="6.25" y="13" width="3.5" height="5" rx="1.25" fill={fill} />
      <Rect x="11.25" y="4" width="3.5" height="14" rx="1.25" fill={fill} />
      <Rect x="16.25" y="8" width="3.5" height="10" rx="1.25" fill={fill} />
    </Svg>
  );
});

const UserFill = forwardRef<Svg, P>(function UserFill({ size = 24, color, strokeWidth, ...rest }, ref) {
  const s = stroke(color, strokeWidth);
  const fill = String(color ?? 'currentColor');
  return (
    <Svg ref={ref} width={size} height={size} viewBox="0 0 24 24" fill="none" {...rest}>
      <Path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2z" fill={fill} {...s} />
      <Circle cx="12" cy="7" r="4" fill={fill} {...s} />
    </Svg>
  );
});

/** Typed as lucide icons so the shared <Icon> resolves theme colors for them. */
export const HomeFilled = HouseFill as unknown as LucideIcon;
export const DumbbellFilled = DumbbellFill as unknown as LucideIcon;
export const ChartColumnFilled = ChartFill as unknown as LucideIcon;
export const UserFilled = UserFill as unknown as LucideIcon;
