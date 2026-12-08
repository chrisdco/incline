import { periodHeadlineText } from '@/contracts/progress/period-headline';
import type { PeriodStats, ProgressRange } from '@/db/types';
import { MUSCLE_LABELS } from '@/lib/labels';

/**
 * One plain sentence on the selected period for the top of Progress:
 * sessions, records, the volume trend and where most work went. Facts only,
 * from the same stats the page shows. Wording lives in the contract so the
 * web Progress page says the same thing.
 */
export function periodHeadline(stats: PeriodStats, range: ProgressRange): string {
  const top = [...stats.muscleDistribution].sort((a, b) => b.sets - a.sets)[0];
  return periodHeadlineText(
    {
      sessions: stats.sessions,
      records: stats.prs.length,
      volumeDeltaPct: stats.trend?.volumeDelta ?? null,
      topMuscle: top ? MUSCLE_LABELS[top.muscle] : null,
    },
    range,
  );
}
