/**
 * The one-sentence summary at the top of Progress (app) and the web Progress
 * page, said by the character (docs/design/MASCOT.md). Pure text from plain
 * numbers, so every surface words the same facts the same way.
 */
export type HeadlineRange = '1w' | '30d' | '3m' | '1y' | 'all';

const SPAN: Record<HeadlineRange, string> = {
  '1w': 'this week',
  '30d': 'in the last 30 days',
  '3m': 'in the last 3 months',
  '1y': 'this year',
  all: 'so far',
};

export interface HeadlineFacts {
  sessions: number;
  /** Records set in the period; omit when the surface can't count them. */
  records?: number;
  /** Volume change, last 7 days (30 for 1y/all) against the 7 (30) before, in %. */
  volumeDeltaPct?: number | null;
  /** Label of the muscle that got the most sets, e.g. "Chest". */
  topMuscle?: string | null;
}

export function periodHeadlineText(facts: HeadlineFacts, range: HeadlineRange): string {
  if (facts.sessions === 0) return range === 'all' ? 'Log a workout to start your history.' : `No workouts ${SPAN[range]} yet.`;
  const parts = [`${facts.sessions} session${facts.sessions === 1 ? '' : 's'} ${SPAN[range]}`];
  const records = facts.records ?? 0;
  if (records) parts.push(`${records} record${records === 1 ? '' : 's'}`);
  const delta = Math.round(facts.volumeDeltaPct ?? 0);
  // Rolling windows (progress.ts computeTrend), not calendar weeks: say so, or a
  // Thursday reads as "this week's volume down 98%".
  const days = range === '1y' || range === 'all' ? 30 : 7;
  if (Math.abs(delta) >= 5) parts.push(`volume ${delta > 0 ? 'up' : 'down'} ${Math.abs(delta)}% in the last ${days} days vs the ${days} before`);
  const lead = parts.join(', ') + '.';
  return facts.topMuscle ? `${lead} Most work went to ${facts.topMuscle.toLowerCase()}.` : lead;
}
