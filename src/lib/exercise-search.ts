/**
 * App side of exercise search. The ranker and vocabulary live in
 * src/contracts/search/exercise-search.ts (shared with web, MCP and Ask);
 * this file only adapts the app's Exercise rows to it.
 */
import { rankSearch } from '@/contracts/search/exercise-search';
import type { Exercise, SearchHit } from '@/db/types';

export {
  buildSearchText,
  damerauLevenshtein,
  matchToken,
  normalizeSearchText,
  parseQuery,
  prefilterTerms,
  scoreField,
  singularize,
  tokenize,
  typoBudget,
} from '@/contracts/search/exercise-search';
export type { TokenMatchLevel } from '@/contracts/search/exercise-search';

/** Pure ranking over app rows; `recentIds` is most-recent first. */
export function rankExercises(exercises: Exercise[], query: string, recentIds?: number[]): SearchHit[] {
  const recent = new Map<number, number>();
  (recentIds ?? []).forEach((id, i) => {
    if (!recent.has(id)) recent.set(id, i < 10 ? 12 : 6);
  });
  return rankSearch(
    query,
    exercises,
    (ex) => ({
      name: ex.name,
      aliases: ex.aliases,
      muscles: [ex.primaryMuscle, ...ex.secondaryMuscles],
      equipment: ex.equipment,
      pattern: ex.movementPattern,
      externalId: ex.externalId,
    }),
    (ex) => recent.get(ex.id) ?? 0,
  ).map((r) => ({ exercise: r.item, score: r.score, matchedOn: r.matchedOn }));
}
