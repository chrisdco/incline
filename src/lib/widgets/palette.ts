/**
 * Accent-aware palettes for the widgets. Reads `src/styles/tokens.ts` (the
 * same source as `themeHex` in lib/theme) directly, so neither the snapshot
 * builders nor the widget bundle drag the settings store (and SQLite) in.
 *
 * Roles follow docs/design/SYSTEM.md §4: the fill (`primary`) paints marks,
 * text in the accent uses `primaryText`, and a label on a fill uses
 * `onPrimary` (white or ink, whichever clears 4.5:1).
 */
import {
  ACCENT_TOKENS,
  BASE_VARS,
  DEFAULT_ACCENT,
  NATIVE_NEUTRALS,
  themeHex,
  type AccentTheme,
  type Scheme as ThemeScheme,
} from '@/styles/tokens';

import { WIDGET_UI } from './scale';
import type { WidgetPalette, WidgetPalettes, WidgetTheme } from './types';

/** "173 80% 27%" → "#0f7a6f". Widget colours must be hex (Android parses no hsl()). */
export function channelsToHex(channels: string): string {
  const [h, s, l] = channels.split(/\s+/).map((v) => parseFloat(v));
  const sat = s / 100;
  const light = l / 100;
  const a = sat * Math.min(light, 1 - light);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = light - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

export function widgetPalette(scheme: ThemeScheme, accent: AccentTheme): WidgetPalette {
  const hex = themeHex(scheme, accent);
  const token = ACCENT_TOKENS[accent] ?? ACCENT_TOKENS[DEFAULT_ACCENT];
  const vars = token.vars[scheme];
  const base = BASE_VARS[scheme];
  return {
    background: hex.background,
    card: hex.card,
    foreground: hex.foreground,
    muted: hex.mutedForeground,
    primary: hex.primary,
    border: hex.border,
    primaryText: channelsToHex(vars['primary-text'] ?? vars.primary),
    onPrimary: channelsToHex(vars['primary-foreground'] ?? base['primary-foreground']),
    track: NATIVE_NEUTRALS[scheme].muted,
    tile: NATIVE_NEUTRALS[scheme].surface2,
    hairline: channelsToHex(base.hairline),
  };
}

/** Both schemes up front — the widget picks by `environment.colorScheme`. */
export function widgetPalettes(accent: AccentTheme): WidgetPalettes {
  return { light: widgetPalette('light', accent), dark: widgetPalette('dark', accent) };
}

/** Palettes + the shared scale: spread into every snapshot builder. */
export function widgetTheme(accent: AccentTheme): WidgetTheme {
  return { ...widgetPalettes(accent), ui: WIDGET_UI };
}
