import { useEffect, useMemo, useState } from 'react';
import { useIsFocused } from 'expo-router';

import { pickAskNote } from '@/contracts/coaching/ask-notes';
import { useActivePlanOverview, useProgressionReview } from '@/hooks/use-data';
import { useAskNotes } from '@/store/ask-notes-store';

/** Home settles first; the note's reads start after this, when it would appear anyway. */
const SETTLE_MS = 1500;

/**
 * Picks today's Ask note on Home (rules in contracts/coaching/ask-notes.ts)
 * and hands it to the tab bar, which shows it beside the Ask button. Renders
 * nothing. Off during a workout. The note itself uses no AI; Ask asks for consent when opened.
 */
export function AskNoteSource({ enabled }: { enabled: boolean }) {
  // Each visit to Home remounts Delayed, so the settle wait starts over.
  return useIsFocused() && enabled ? <Delayed /> : null;
}

function Delayed() {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => clearTimeout(t);
  }, []);
  return settled ? <Picker /> : null;
}

function Picker() {
  const { data: overview } = useActivePlanOverview();
  const { data: review } = useProgressionReview();
  // Read once per visit: marking this note shown must not re-run the daily cap and hide it.
  const [shown] = useState(() => useAskNotes.getState().shown);
  const offer = useAskNotes((s) => s.offer);
  const [now] = useState(() => Date.now());

  const note = useMemo(() => {
    if (!review) return null;
    return pickAskNote({
      now,
      shown,
      stalls: review.findings.map((f) => ({ exerciseKey: f.exerciseKey, name: f.name, sessions: f.sessions, status: f.status })),
      plan: overview
        ? {
            name: overview.programName,
            finished: overview.finished,
            week: overview.week,
            phase: overview.phase,
            phases: overview.phases,
            weekStart: overview.weekStart,
            days: overview.progress.days,
          }
        : null,
    });
  }, [review, overview, shown, now]);

  useEffect(() => {
    offer(note);
  }, [note, offer]);
  useEffect(() => () => offer(null), [offer]);
  return null;
}
