/**
 * Static thumbnails for exercise GIFs. A 44 dp row thumb used to load the full
 * animated GIF (~280 KB) and the image disk cache kept each one; these stills
 * are ~1.2 KB (first frame, 128 px WebP), built by scripts/exercise-thumbs.py
 * and served from this repo's `exercise-thumbs-v1` tag. Full GIFs stay on the
 * exercise detail screen.
 */
const GIF_BASE = 'https://cdn.jsdelivr.net/gh/JahelCuadrado/ExerciseGymGifsDB@v1.1.0/';
const THUMB_BASE = 'https://cdn.jsdelivr.net/gh/chrisdco/incline@exercise-thumbs-v1/cdn/exercise-thumbs/';

/** Thumb URL for a catalog GIF, or null when the GIF isn't from the catalog source. */
export function exerciseThumbUrl(gifUrl: string | null | undefined): string | null {
  if (!gifUrl?.startsWith(GIF_BASE) || !gifUrl.endsWith('.gif')) return null;
  return `${THUMB_BASE}${gifUrl.slice(GIF_BASE.length, -4)}.webp`;
}
