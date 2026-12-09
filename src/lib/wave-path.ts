/** Path maths for the wavy divider (src/components/layout/wavy-divider.tsx). */
export const WAVE_HEIGHT = 6;
const WAVELENGTH = 8;

/** A sine-like path across `width`: one quadratic curve, then smooth repeats. */
export function wavePath(width: number, height = WAVE_HEIGHT, wavelength = WAVELENGTH): string {
  const mid = height / 2;
  const half = wavelength / 2;
  const amp = mid - 1;
  let d = `M0 ${mid} Q${half / 2} ${mid - amp} ${half} ${mid}`;
  for (let x = half; x < width; x += half) d += ` T${Math.min(x + half, width)} ${mid}`;
  return d;
}
