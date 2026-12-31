/** The weights a coach set, as the workout reads them. Applying them is in coach-suggestions.ts. */
import { exerciseRefKeyFromRow } from '@/sync/exercise-ref';

import { openDatabase } from '../client';

/** What counts from an applied suggestion: the coach's weights, each for one workout. */
export interface CoachAnswer {
  /** When it was applied: a workout started after this uses the weights up. */
  at: number;
  loads: { ref: string; kg: number }[];
  /** Weights the person swapped back for Incline's. */
  off: string[];
}

export function parseAnswer(json: string | null): CoachAnswer | null {
  try {
    const v = JSON.parse(json ?? 'null') as Partial<CoachAnswer> | null;
    if (!v || typeof v.at !== 'number' || !Array.isArray(v.loads)) return null;
    return {
      at: v.at,
      loads: v.loads.filter((l) => typeof l?.ref === 'string' && typeof l.kg === 'number' && l.kg > 0).map(({ ref, kg }) => ({ ref, kg })),
      off: Array.isArray(v.off) ? v.off.filter((r) => typeof r === 'string') : [],
    };
  } catch {
    return null;
  }
}

export interface CoachLoad {
  suggestion: string;
  from: string;
  ref: string;
  kg: number;
  at: number;
}

/** The newest weight a coach set for each of these lifts. The caller checks it isn't used up. */
export async function getCoachLoads(exerciseIds: readonly number[]): Promise<Map<number, CoachLoad>> {
  const out = new Map<number, CoachLoad>();
  const db = await openDatabase();
  const rows = await db.getAllAsync<{ id: string; from_name: string; answer: string | null }>("SELECT id, from_name, answer FROM coach_suggestions WHERE status IN ('applied', 'part') AND answer IS NOT NULL");
  // Swapped back counts too: the weight before it must not come up again.
  const byRef = new Map<string, CoachLoad & { off: boolean }>();
  for (const r of rows) {
    const answer = parseAnswer(r.answer);
    for (const l of answer?.loads ?? []) {
      if ((byRef.get(l.ref)?.at ?? 0) >= answer!.at) continue;
      byRef.set(l.ref, { suggestion: r.id, from: r.from_name, ref: l.ref, kg: l.kg, at: answer!.at, off: answer!.off.includes(l.ref) });
    }
  }
  if (!byRef.size || !exerciseIds.length) return out;
  const exercises = await db.getAllAsync<{ id: number; is_custom: number; uuid: string | null; external_id: string | null }>(
    `SELECT id, is_custom, uuid, external_id FROM exercises WHERE id IN (${exerciseIds.map(() => '?').join(',')})`,
    ...exerciseIds,
  );
  for (const e of exercises) {
    const load = byRef.get(exerciseRefKeyFromRow(e.id, e) ?? '');
    if (load && !load.off) out.set(e.id, load);
  }
  return out;
}
