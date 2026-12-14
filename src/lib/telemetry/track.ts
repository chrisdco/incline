/**
 * Data-layer-safe entry to recordEvent: loads the recorder lazily, because it
 * pulls in React Native, which the Node test runtime can't load. Never throws.
 */
import type { EventName, EventProps } from '@/contracts/telemetry/events';

export function track<N extends EventName>(name: N, props: EventProps[N]): void {
  if (process.env.VITEST) return;
  void import('./events').then((m) => m.recordEvent(name, props)).catch(() => {});
}
