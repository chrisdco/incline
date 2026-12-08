import { useEffect } from 'react';

import { hideRestOngoing } from '@/lib/rest-ongoing/notify';
import { useSettings } from '@/store/settings-store';

/**
 * Turning Rest timer alerts off takes the lock-screen countdown down at once,
 * wherever the switch was flipped. The session screen's own gate only runs
 * while it renders, and Settings can be open without it (deep link, or a
 * frozen screen under the stack), which left the countdown up. Turning alerts
 * back on needs nothing here: the session screen posts again on its next rest.
 */
export function useRestAlertsGate(): void {
  useEffect(
    () =>
      useSettings.subscribe((s, prev) => {
        if (prev.restSoundEnabled && !s.restSoundEnabled) void hideRestOngoing();
      }),
    [],
  );
}
