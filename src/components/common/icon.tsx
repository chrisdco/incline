import { type ComponentProps } from 'react';
import { type LucideIcon } from 'lucide-react-native';
import { useIconColor, type IconColor } from '@/lib/icon-color';

/** A name the icons know, or a real colour: any other word would be drawn black. */
export type IconTint = IconColor | `#${string}` | `hsl${string}` | `rgb${string}`;

type IconProps = Omit<ComponentProps<LucideIcon>, 'color'> & {
  icon: LucideIcon;
  color?: IconTint;
  /** Solid, in its own colour. `fill="currentColor"` comes out black on every platform. */
  filled?: boolean;
};

export function Icon({ icon: LucideIcon, color = 'primary', size = 20, filled = false, ...rest }: IconProps) {
  // Resolves token names (e.g. "primary") against the Settings accent + scheme.
  // Raw hex/rgb strings pass through unchanged.
  const resolved = useIconColor(color);
  return <LucideIcon size={size} color={resolved} {...(filled ? { fill: resolved } : null)} {...rest} />;
}
