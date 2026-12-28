import { useCallback, useEffect, useEffectEvent, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import {
  cancelRestCompleteNotification,
  scheduleRestCompleteNotification,
} from '@/lib/rest-notification';
import { formatNextSet, type RestNextSet } from '@/lib/rest-ongoing/build';
import {
  hideRestOngoing,
  readRestOngoingDeadline,
  restOngoingIsShown,
  showRestOngoing,
  subscribeRestOngoingActions,
} from '@/lib/rest-ongoing/notify';
import { restTick, restToResume } from '@/lib/rest-clock';
import { readSavedRest, saveRest } from '@/lib/rest-saved';
import {
  consumeRestRequest,
  subscribeRestRequest,
  type RestRequest,
} from '@/lib/rest-timer-signal';
import {
  REST_TIMER_IDLE,
  selectRestJustFinished,
  selectRestVisible,
  useRestTimerStore,
} from '@/store/rest-timer-store';

const store = useRestTimerStore;

/**
 * Rest-timer controller for the session screen.
 *
 * The countdown lives in `rest-timer-store`, and this hook only subscribes to
 * the rarely-changing flags (`running`, `visible`, `justFinished`). The 1s
 * tick writes `remaining`, which only the timer bar reads (`RestTimerBar`),
 * so a rest — most of a gym session — no longer re-renders every set row.
 *
 * Handles backgrounding via wall-clock deadlines, and schedules a local
 * notification so rest completion still alerts when the user leaves the session.
 *
 * `ongoing` feeds the Android lock-screen / shade notification
 * (`src/lib/rest-ongoing`), which mirrors this store: its Skip / +30s call the
 * same `stop` / `add` as the in-app bar. Like the rest-complete alert, it
 * follows Rest timer alerts (`notify`): off means no notification at all,
 * and turning it off mid-rest takes the running one down.
 */
export function useRestTimer(opts?: {
  notify?: boolean;
  sessionId?: number;
  ongoing?: { exerciseName: string | null; next: RestNextSet | null };
}) {
  const notify = opts?.notify !== false;
  const sessionId = opts?.sessionId;
  const ongoingName = opts?.ongoing?.exerciseName ?? null;
  const ongoingNext = opts?.ongoing?.next ?? null;
  // Primitive key: the notification re-posts only when its text would change.
  const ongoingKey = `${ongoingName ?? ''}|${formatNextSet(ongoingNext) ?? ''}`;
  const running = useRestTimerStore((s) => s.running);
  const deadline = useRestTimerStore((s) => s.deadline);
  const visible = useRestTimerStore(selectRestVisible);
  const justFinished = useRestTimerStore(selectRestJustFinished);

  // A different session must not inherit the previous one's countdown.
  useEffect(() => {
    const cur = store.getState();
    if (cur.sessionId !== (sessionId ?? null)) {
      store.setState({ sessionId: sessionId ?? null, ...REST_TIMER_IDLE });
    }
  }, [sessionId]);

  const syncNotification = useCallback(
    async (seconds: number | null) => {
      if (!notify) {
        await cancelRestCompleteNotification();
        return;
      }
      if (seconds == null || seconds <= 0) {
        await cancelRestCompleteNotification();
        return;
      }
      await scheduleRestCompleteNotification(seconds, { sessionId });
    },
    [notify, sessionId],
  );

  /** Recompute from the deadline; ends the rest when it has passed. */
  const tick = useCallback(() => {
    const cur = store.getState();
    if (cur.deadline <= 0) return;
    const next = restTick(cur, Date.now());
    if (next.done) {
      store.setState({ remaining: 0, running: false, deadline: 0 });
      void syncNotification(null);
      return;
    }
    if (next.deadline !== cur.deadline) {
      // The phone's clock was set back: same rest, new end time.
      store.setState({ remaining: next.remaining, deadline: next.deadline });
      void syncNotification(next.remaining);
    } else if (next.remaining !== cur.remaining) {
      store.setState({ remaining: next.remaining });
    }
  }, [syncNotification]);

  const start = useCallback(
    (seconds: number): { replaced: boolean; discardedSeconds: number } => {
      if (seconds <= 0) return { replaced: false, discardedSeconds: 0 };
      // Auto-start replacing auto-start is standard (Strong/Hevy do the
      // same). Only report when a genuinely large remainder is discarded —
      // per-round superset restarts stay quiet.
      const { deadline } = store.getState();
      const discardedSeconds =
        deadline > 0 ? Math.max(0, Math.ceil((deadline - Date.now()) / 1000)) : 0;
      store.setState({
        total: seconds,
        remaining: seconds,
        running: true,
        deadline: Date.now() + seconds * 1000,
      });
      void syncNotification(seconds);
      return { replaced: discardedSeconds > 0, discardedSeconds };
    },
    [syncNotification],
  );

  const stop = useCallback(() => {
    store.setState(REST_TIMER_IDLE);
    void syncNotification(null);
    void hideRestOngoing();
  }, [syncNotification]);

  const add = useCallback(
    (delta: number) => {
      // From the wall-clock deadline, not `remaining`: the 1s tick may not
      // have run while backgrounded (a +30s from the shade).
      const { deadline: d, remaining } = store.getState();
      const left = d > 0 ? Math.max(0, Math.ceil((d - Date.now()) / 1000)) : remaining;
      const next = Math.max(0, left + delta);
      if (next === 0) {
        // Dropping to zero ends the rest instead of leaving a dead 0s timer.
        store.setState({ remaining: 0, running: false, deadline: 0 });
        void syncNotification(null);
      } else {
        store.setState({ remaining: next, running: true, deadline: Date.now() + next * 1000 });
        void syncNotification(next);
      }
    },
    [syncNotification],
  );

  useEffect(() => {
    // A "+1 min" tap in the shade restarts rest here — including a cold start,
    // where the request waits in the signal bus until this screen mounts.
    const accept = (request: RestRequest) => {
      if (request.sessionId != null && sessionId != null && request.sessionId !== sessionId) return;
      if (request.seconds > 0) start(request.seconds);
    };
    const pending = consumeRestRequest(sessionId);
    if (pending) accept(pending);
    return subscribeRestRequest(accept);
  }, [start, sessionId]);

  // Adopt a deadline that native Skip/+30s presses changed while JS wasn't
  // listening (cold start, or this screen was unmounted). Until checked, the
  // sync below must not cancel that notification.
  const [adoptedFor, setAdoptedFor] = useState<number | null>(null);
  useEffect(() => {
    if (sessionId == null) return;
    let live = true;
    const adopt = async (to: number | null) => {
      if (!live) return;
      const cur = store.getState();
      if (to != null && cur.sessionId === sessionId && Math.abs(to - cur.deadline) > 999) {
        const secs = Math.ceil((to - Date.now()) / 1000);
        if (secs > 0) {
          store.setState({
            remaining: secs,
            total: Math.max(cur.running ? cur.total : 0, secs),
            running: true,
            deadline: to,
          });
          void syncNotification(secs);
        }
      }
      if (to == null) await resumeSaved();
      if (live) setAdoptedFor(sessionId);
    };
    // Killed during a rest: the bar picks up where the clock is now. Its alert
    // was scheduled with the phone and is still coming.
    const resumeSaved = async () => {
      const saved = await readSavedRest();
      const skippedInShade = saved != null && (await restOngoingIsShown());
      const cur = store.getState();
      if (!live || skippedInShade || cur.running || cur.sessionId !== sessionId) return;
      const left = restToResume(saved, sessionId, Date.now());
      if (!saved || left == null || left.done) return;
      store.setState({
        remaining: left.remaining,
        total: Math.max(saved.total, left.remaining),
        running: true,
        deadline: left.deadline,
      });
    };
    void readRestOngoingDeadline(sessionId).then(adopt);
    return () => {
      live = false;
    };
  }, [sessionId, syncNotification]);

  // Mirror the store into the ongoing notification. `deadline` only changes
  // on start / add / stop, never per tick.
  // Effect event reads the latest name / next set without making their object
  // identity a dependency; ongoingKey re-posts only when the text changes.
  const postOngoing = useEffectEvent((id: number, until: number) => {
    void showRestOngoing({ sessionId: id, exerciseName: ongoingName, deadline: until, next: ongoingNext });
  });
  useEffect(() => {
    if (sessionId == null || adoptedFor !== sessionId) return;
    if (notify && running && deadline > Date.now()) postOngoing(sessionId, deadline);
    else void hideRestOngoing();
  }, [adoptedFor, sessionId, running, deadline, ongoingKey, notify]);

  // Kept while it runs, so a killed app can resume it.
  useEffect(() => {
    if (sessionId == null || adoptedFor !== sessionId) return;
    void saveRest(running && deadline > 0 ? { sessionId, deadline, total: store.getState().total } : null);
  }, [adoptedFor, sessionId, running, deadline]);

  useEffect(
    () => subscribeRestOngoingActions({ onSkip: stop, onAdd: (seconds) => add(seconds) }),
    [stop, add],
  );

  useEffect(() => {
    if (!running) return;
    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'active') tick();
    });
    tick();
    const iv = setInterval(tick, 1000);
    return () => {
      clearInterval(iv);
      sub.remove();
    };
  }, [running, tick]);

  useEffect(() => {
    if (!justFinished) return;
    void syncNotification(null);
    const t = setTimeout(() => {
      store.setState({ total: 0, deadline: 0 });
    }, 1400);
    return () => clearTimeout(t);
  }, [justFinished, syncNotification]);

  return { running, visible, justFinished, start, stop, add };
}
