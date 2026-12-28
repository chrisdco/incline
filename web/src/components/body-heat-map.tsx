import { bodyRegionsFromCounts } from "../../../src/contracts/body/body-map";
import { BODY_SIDES, BODY_SPRITE, type BodySide } from "@/lib/body-paths.generated";
import { cn } from "@/lib/cn";

/** Fill strength per intensity (1–3), same three steps as the app's map (45/72/100%). */
const LEVEL_OPACITY = [0, 0.45, 0.72, 1];

/**
 * Each muscle is a <use> into the cached sprite (BODY_SPRITE): the page
 * carries a few hundred bytes per figure, not ~30 KB of path data twice
 * (HTML + React payload). fill/fill-opacity/stroke set here inherit into it.
 */
function Figure({ name, side, levels, label, small }: { name: "front" | "back"; side: BodySide; levels: Map<string, number>; label: string; small: boolean }) {
  return (
    <figure className="flex flex-col items-center gap-1">
      <svg viewBox={side.viewBox} className={small ? "h-32 w-auto" : "h-56 w-auto md:h-64"} aria-hidden="true">
        {side.parts.map((slug) => {
          const level = levels.get(slug) ?? 0;
          return (
            <use
              key={slug}
              href={`${BODY_SPRITE}#${name}-${slug}`}
              className={level ? "fill-teal-600 dark:fill-teal-400" : "fill-zinc-200 dark:fill-zinc-800"}
              style={level ? { fillOpacity: LEVEL_OPACITY[level] } : undefined}
            />
          );
        })}
        <use href={`${BODY_SPRITE}#${name}-outline`} className="stroke-zinc-300 dark:stroke-zinc-700" />
      </svg>
      {small ? null : <figcaption className="text-[11px] text-zinc-500">{label}</figcaption>}
    </figure>
  );
}

/**
 * Front and back figures shaded by sets per muscle, the app's body map
 * (paths generated from react-native-body-highlighter; muscle → region rules
 * in src/contracts/body). Darker = more sets, relative to your busiest muscle.
 */
export function BodyHeatMap({
  counts,
  size = "md",
  label,
  className,
}: {
  counts: Record<string, number>;
  size?: "sm" | "md";
  /** Screen-reader text; defaults to the most-worked muscles with set counts. */
  label?: string;
  className?: string;
}) {
  const small = size === "sm";
  const levels = new Map(bodyRegionsFromCounts(counts).map((r) => [r.slug as string, r.intensity]));
  const top = Object.entries(counts)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([m, n]) => `${m.replace(/_/g, " ")} ${n} sets`);
  return (
    <div role="img" aria-label={label ?? (top.length ? `Body map, most worked: ${top.join(", ")}` : "Body map, nothing trained in range")} className={cn("flex justify-center", small ? "gap-1" : "gap-4", className)}>
      <Figure name="front" side={BODY_SIDES.front} levels={levels} label="Front" small={small} />
      <Figure name="back" side={BODY_SIDES.back} levels={levels} label="Back" small={small} />
    </div>
  );
}
