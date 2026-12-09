/**
 * The one spacing and type scale every home-screen widget uses
 * (docs/design/SYSTEM.md → "Home-screen widgets").
 *
 * The widget runtime evaluates each layout function as a string with no
 * module scope, so a layout cannot import these values: they arrive in props
 * as `ui` (see `WidgetTheme`). Change a value here and every widget follows
 * on the next refresh, no native build needed.
 *
 * Pure data with no imports: `placeholder.ts` reads it by relative path, and
 * the native layout-registry bundle stubs every non-relative import.
 */
export const WIDGET_UI = {
  /** Card inset, as `p-4` inside app cards. */
  pad: 16,
  /** Inset once a widget is one row tall (≤ 2x1). */
  padCompact: 12,
  /** Tight pairs: value → unit, dot → letter. */
  gapXs: 4,
  /** Related items: label → value, tile → tile. */
  gap: 8,
  /** Between blocks: calendar → stats, title → grid. */
  gapLg: 12,
  /** Widget card corners (Android's widget radius sits in 16–28). */
  cardRadius: 24,
  /** Tappable tiles inside a widget (`rounded-xl` controls). */
  tileRadius: 12,
  /** Tile height: the 44 pt touch minimum on the 4 pt grid. */
  tileHeight: 48,
  /** Round action in Quick start. */
  action: 40,
  /** Type sizes, all from the app scale (11 · 12 · 14 · 16 · 20 · 24 · 30). */
  type: {
    /** Day letters, captions, footers (`text-2xs`). */
    micro: 11,
    /** Eyebrow labels above a value (`text-xs`). */
    label: 12,
    /** Detail lines, units next to a value (`text-sm`). */
    body: 14,
    /** Widget titles, tile names, stat values in dense layouts (`text-base`). */
    title: 16,
    /** The value a widget exists to show (`text-xl`). */
    value: 20,
    /** Hero number when there is room (`text-2xl`). */
    hero: 24,
    /** Hero number on a roomy widget (`text-3xl`). */
    heroLg: 30,
  },
} as const;

export type WidgetUi = typeof WIDGET_UI;
