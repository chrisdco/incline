/** The Incline mark (assets/brand/incline-mark.svg), drawn in currentColor. */
export function InclineMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 1024 1024" width={size} height={size} aria-hidden="true" className={className}>
      <g fill="currentColor" transform="translate(512 512) scale(0.68) translate(-558 -686)">
        <path d="M490 418 L582 489 Q585 492 581 494 L476 528 Q472 529 472 525 L487 421 Q488 416 490 418 Z" />
        <path d="M594 541 L595 900 Q596 924 652 952 L652 955 L465 955 L465 952 Q522 924 523 900 L524 622 Q523 603 466 588 L465 584 Z" />
      </g>
    </svg>
  );
}
