/**
 * Whether auto-rest should start after completing a set.
 * Solo: always. Superset: only when the round is finished, i.e. every other
 * exercise of the group has done its nth set too, or has none left to do.
 * Rounds are counted, not read from setIndex: warm-ups, drops and deleted
 * sets shift the index of one exercise and not the other.
 * `replaced` (new exercise -> the one it was swapped for): a swap halfway goes
 * on counting from the rounds the old exercise did.
 */
export function shouldStartRestAfterComplete(
  sets: {
    id: number;
    exerciseId: number;
    setIndex: number;
    completed: boolean;
    supersetGroup: number | null;
    setType?: string | null;
  }[],
  completedSetId: number,
  replaced: Readonly<Record<number, number>> = {},
): { start: boolean; kind: 'set' | 'superset' } {
  const target = sets.find((s) => s.id === completedSetId);
  if (!target || !target.completed) return { start: false, kind: 'set' };

  // A drop set follows with no rest (WORKOUT-SETS.md "Drop sets"): hold the
  // timer while the next set of this exercise is an unfinished drop.
  const next = sets
    .filter((s) => s.exerciseId === target.exerciseId && s.setIndex > target.setIndex)
    .sort((a, b) => a.setIndex - b.setIndex)[0];
  if (next && next.setType === 'drop' && !next.completed) return { start: false, kind: 'set' };

  const groupId = target.supersetGroup;
  if (groupId == null) return { start: true, kind: 'set' };

  const groupExerciseIds = [
    ...new Set(sets.filter((s) => s.supersetGroup === groupId).map((s) => s.exerciseId)),
  ];
  if (groupExerciseIds.length <= 1) return { start: true, kind: 'set' };

  const warmup = target.setType === 'warmup';
  const roundsOf = (exerciseId: number) =>
    sets
      .filter((s) => s.exerciseId === exerciseId && s.setType !== 'drop' && (s.setType === 'warmup') === warmup)
      .sort((a, b) => a.setIndex - b.setIndex);
  /** Rounds done before the swap, also through several swaps and back again. */
  const doneBefore = (exerciseId: number): number => {
    const seen = new Set([exerciseId]);
    let done = 0;
    for (let id = replaced[exerciseId]; id !== undefined && !seen.has(id); id = replaced[id]) {
      seen.add(id);
      done += roundsOf(id).filter((s) => s.completed).length;
    }
    return done;
  };
  // A drop belongs to the round of the set above it.
  const round =
    doneBefore(target.exerciseId) + roundsOf(target.exerciseId).filter((s) => s.setIndex <= target.setIndex).length;
  const roundDone = groupExerciseIds.every((exerciseId) => {
    if (exerciseId === target.exerciseId) return true;
    const own = roundsOf(exerciseId);
    return own.every((s) => s.completed) || doneBefore(exerciseId) + own.filter((s) => s.completed).length >= round;
  });
  return { start: roundDone, kind: 'superset' };
}
