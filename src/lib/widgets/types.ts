/**
 * Shared shape for the Android home-screen widgets.
 *
 * The widget runtime is isolated: no hooks, no timers, no module-scope values,
 * and on Android `environment` carries only `colorScheme` plus the widget's
 * `width`/`height` in dp (expo-widgets patch). Everything a layout renders —
 * copy, numbers, *both* colour palettes and the spacing/type scale — therefore
 * arrives in props. Snapshot builders stay pure (`build-*.ts`) so formatting is
 * unit-tested here instead of being duplicated inside the widget bundle.
 */
import type { WidgetUi } from './scale';

export interface WidgetPalette {
  /** Screen background (unused by cards, kept for parity with the app). */
  background: string;
  /** Widget card fill (`surface-1`). */
  card: string;
  foreground: string;
  /** Labels, units, captions (`muted-foreground`). */
  muted: string;
  /** Accent fill: trained days, bars, the one action. */
  primary: string;
  /** Legacy outline colour; new layouts use `hairline` / `track`. */
  border: string;
  /** Accent as text on the card (`primary-text`, ≥ 4.5:1). */
  primaryText: string;
  /** Label on an accent fill (`primary-foreground`: white or ink). */
  onPrimary: string;
  /** Empty dots, zero bars, untrained-day rings (`muted`). */
  track: string;
  /** Tappable tiles inside the card (`surface-2`). */
  tile: string;
  /** Dividers between columns (`hairline`). */
  hairline: string;
}

export interface WidgetPalettes {
  light: WidgetPalette;
  dark: WidgetPalette;
}

/** Palettes plus the shared scale: what every widget's props carry. */
export interface WidgetTheme extends WidgetPalettes {
  ui: WidgetUi;
}

/** The theme part of a builder's input, copied onto its props. */
export function themeOf(input: WidgetTheme): WidgetTheme {
  return { light: input.light, dark: input.dark, ui: input.ui };
}

export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return count === 1 ? singular : pluralForm;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function pad(value: number): string {
  return value.toString().padStart(2, '0');
}

/**
 * Absolute "updated" stamp. A relative label ("2h ago") would silently rot —
 * widgets cannot recompute — so stay truthful: time only while it is still
 * today, weekday + time later this year, date beyond that.
 */
export function formatUpdatedAt(at: number, now: number): string {
  const date = new Date(at);
  const current = new Date(now);
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const sameDay =
    date.getFullYear() === current.getFullYear() &&
    date.getMonth() === current.getMonth() &&
    date.getDate() === current.getDate();
  if (sameDay) return `Updated ${time}`;
  if (date.getFullYear() === current.getFullYear()) {
    return `Updated ${WEEKDAYS[date.getDay()]} ${time}`;
  }
  return `Updated ${MONTHS[date.getMonth()]} ${date.getDate()}`;
}

/** "just now" / "12 min" / "1h 05m" — used for an in-progress session. */
export function formatElapsed(startedAt: number, now: number): string {
  const seconds = Math.max(0, Math.floor((now - startedAt) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${pad(minutes % 60)}m`;
}
