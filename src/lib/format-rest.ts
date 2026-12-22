/** Rest between sets, as shown on rows: 45 → "45s", 120 → "2 min", 90 → "1:30". */
export function formatRest(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const r = sec % 60;
  return r ? `${m}:${String(r).padStart(2, '0')}` : `${m} min`;
}
