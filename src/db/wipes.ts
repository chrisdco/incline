/**
 * How many times this phone's data was wiped since the app opened (reset.ts).
 * Slow work that began for one account notes the count, and saves nothing if
 * it has moved by the time it is done.
 */
let wipes = 0;

export function wipeCount(): number {
  return wipes;
}

/** Only `resetUserData` calls this, inside its transaction. */
export function countWipe(): void {
  wipes += 1;
}
