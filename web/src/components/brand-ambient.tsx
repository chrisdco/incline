import { hashSeed, SCENE_VIEWBOX, sceneDots, type SceneDots } from "../../../src/contracts/visual/ask-scenes";
import { HERO_DOTS } from "../../../src/contracts/visual/hero-dots";
import type { SceneKind } from "../../../src/contracts/ai/ask-brief";

/**
 * The app's Ask ambient (src/components/ai/ask-ambient.tsx) on the web: the
 * brand gradient, the same dither scene drawn from src/contracts/visual, then
 * a fade into the page. `week` comes from the server (weekKey()) so server and
 * client draw the same field. Decorative; fills the nearest `relative`
 * ancestor. `band` is the thin thread version, gradient only (AskAmbientBand).
 */
export function BrandAmbient({ scene, week, band = false }: { scene: SceneKind; week: string; band?: boolean }) {
  return (
    <div className={band ? "brand-ambient brand-ambient-band" : "brand-ambient"} aria-hidden="true">
      {band ? null : <SceneSvg key={scene} dots={sceneDots(scene, hashSeed(`${scene}:${week}`))} />}
    </div>
  );
}

function SceneSvg({ dots }: { dots: SceneDots }) {
  return (
    <svg className="brand-ambient-dots" viewBox={SCENE_VIEWBOX} preserveAspectRatio="xMidYMid slice" focusable="false">
      {dots.bands.map((b) => (
        <path key={b.opacity} d={b.d} fill="currentColor" opacity={b.opacity} />
      ))}
    </svg>
  );
}

/** The AI mark as dots (the app's AskMark), above the idle headline. */
export function AskMark({ size = 44 }: { size?: number }) {
  return (
    <svg className="ask-mark" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <path d={HERO_DOTS.mark} fill="currentColor" opacity={0.95} />
    </svg>
  );
}
