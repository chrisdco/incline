/**
 * Theme for a widget's placeholder props: what a freshly placed widget shows
 * until the app posts its first snapshot. Default accent (teal), both schemes.
 *
 * Widget files import this by RELATIVE path (`../lib/widgets/placeholder`):
 * the native layout-registry bundle stubs every non-relative import, so an
 * `@/` import here would turn into `undefined` in the embedded placeholder.
 * Hence the literal colours instead of `widgetTheme()`; a unit test holds them
 * equal to `widgetTheme(DEFAULT_ACCENT)`.
 */
import { WIDGET_UI } from './scale';
import type { WidgetTheme } from './types';

export const PLACEHOLDER_THEME: WidgetTheme = {
  light: {
    background: '#f5f5f7',
    card: '#ffffff',
    foreground: '#09090b',
    muted: '#65656f',
    primary: '#0D9488',
    border: '#d9d9de',
    primaryText: '#0e7c6f',
    onPrimary: '#09090b',
    track: '#e4e4e7',
    tile: '#f0f0f2',
    hairline: '#e4e4e7',
  },
  dark: {
    background: '#111113',
    card: '#1a1a1d',
    foreground: '#fafafa',
    muted: '#9e9ea8',
    primary: '#2DD4BF',
    border: '#34343a',
    primaryText: '#2bd4bd',
    onPrimary: '#09090b',
    track: '#3f3f46',
    tile: '#232327',
    hairline: '#2a2a2f',
  },
  ui: WIDGET_UI,
};
