interface Kept {
  name: string;
  finished: 'here' | 'elsewhere';
}

/** What to say about finished workouts that came back after a delete. Null = nothing. */
export function keptWorkoutsMessage(kept: readonly Kept[]): { title: string; description: string } | null {
  if (kept.length === 0) return null;
  if (kept.length > 1) {
    return {
      title: `Kept ${kept.length} finished workouts`,
      description: 'They were deleted on one phone and finished on another. Delete them again if you meant to.',
    };
  }
  const [{ name, finished }] = kept;
  return {
    title: `Kept ${name.trim() || 'your workout'}`,
    description: finished === 'here'
      ? 'Another phone deleted it before you finished. Delete it again if you meant to.'
      : 'You deleted it here, but it was finished on another phone. Delete it again if you meant to.',
  };
}
