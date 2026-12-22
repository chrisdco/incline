/**
 * The number being typed right now, if any.
 *
 * A number field saves when the cursor leaves it, but a button tapped while
 * the keyboard is up does not move the cursor. So a set could be ticked at the
 * old weight while the row showed the new one. Every action that reads or
 * leaves the sets calls `commitOpenNumber()` first.
 */
let open: (() => void) | null = null;

/** Register the focused field's save; returns the un-register. */
export function holdOpenNumber(commit: () => void): () => void {
  open = commit;
  return () => {
    if (open === commit) open = null;
  };
}

/** Save the number being typed. True when there was one. */
export function commitOpenNumber(): boolean {
  const commit = open;
  open = null;
  commit?.();
  return commit != null;
}
