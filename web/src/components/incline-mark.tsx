/**
 * The Incline mark (assets/brand/incline-mark.svg), drawn in currentColor.
 * The viewBox hugs the glyph, so `size` is its height and it reads at nav
 * size; the padded square tile is for the app icon only.
 */
export function InclineMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="455 406 207 559" height={size} width={(size * 207) / 559} aria-hidden="true" className={className}>
      <g fill="currentColor">
        <path d="M490 418 L582 489 Q585 492 581 494 L476 528 Q472 529 472 525 L487 421 Q488 416 490 418 Z" />
        <path d="M594 541 L595 900 Q596 924 652 952 L652 955 L465 955 L465 952 Q522 924 523 900 L524 622 Q523 603 466 588 L465 584 Z" />
      </g>
    </svg>
  );
}
