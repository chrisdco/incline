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
  /** Volume change, latest week (or month for 1y/all) against the one before, in %. */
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
  const unit = range === '1y' || range === 'all' ? 'month' : 'week';
  if (Math.abs(delta) >= 5) parts.push(`this ${unit}'s volume ${delta > 0 ? 'up' : 'down'} ${Math.abs(delta)}% on last ${unit}`);
  const lead = parts.join(', ') + '.';
  return facts.topMuscle ? `${lead} Most work went to ${facts.topMuscle.toLowerCase()}.` : lead;
}
