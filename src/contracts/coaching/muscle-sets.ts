/**
 * The one rule for "sets per muscle": which sets count, and for which muscles.
 * The app, Ask, the MCP server and plans all use it, so one week gives one answer.
 *
 * Only `working` sets with reps count. TECH-DECISIONS section 4 keeps drop and
 * failure sets apart from working sets and leaves whether they join them to #126.
 * Weight is not needed, so bodyweight sets count.
 */
export const isWorkingSet = (s: { setType?: string | null; reps: number }): boolean => (!s.setType || s.setType === 'working') && s.reps > 0;

/** What one counted set gives each muscle: 1 for the main muscle, 0.5 for each helper. */
export function muscleCredits(primary: string | null | undefined, secondary: readonly string[]): { muscle: string; sets: number }[] {
  const out: { muscle: string; sets: number }[] = [];
  if (primary && primary !== 'other') out.push({ muscle: primary, sets: 1 });
  for (const m of secondary) if (m !== primary && m !== 'other') out.push({ muscle: m, sets: 0.5 });
  return out;
}
