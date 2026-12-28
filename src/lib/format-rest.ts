/**
 * The rest pill in the workout header: its text and what a screen reader says.
 * `null` = not read yet. That is a dash, never "Off": Off is something the person chose.
 */
export function restPill(sec: number | null): { text: string; label: string } {
  if (sec == null) return { text: '–', label: 'Rest timer, still loading. Activate to set.' };
  if (sec <= 0) return { text: 'Off', label: 'Rest timer off. Activate to set.' };
  return { text: formatRest(sec), label: `Rest timer, ${sec} seconds. Activate to change.` };
}

/** Rest between sets, as shown on rows: 45 → "45s", 120 → "2 min", 90 → "1:30". */
export function formatRest(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const r = sec % 60;
  return r ? `${m}:${String(r).padStart(2, '0')}` : `${m} min`;
}
