/**
 * A tapped inbox push marks its item read, like a tap in the inbox does. The
 * tap is handled where no auth is at hand (notification routing), so the id
 * waits here until `usePushSync` (which has the person's token) takes it.
 */
let pending: string[] = [];
const listeners = new Set<() => void>();

export function queueInboxRead(id: string): void {
  if (!pending.includes(id)) pending = [...pending, id].slice(-20);
  for (const l of listeners) l();
}

export function takeInboxReads(): string[] {
  const ids = pending;
  pending = [];
  return ids;
}

/** Put ids back after a failed write (offline); the next foreground retries. */
export function returnInboxReads(ids: string[]): void {
  pending = [...new Set([...ids, ...pending])].slice(-20);
}

export function subscribeInboxReads(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
