/**
 * Exercise identity, shared by every surface (app, web, MCP, Ask).
 *
 * Two problems this solves:
 * 1. Gym names the catalog doesn't use. The ExerciseDB catalog calls the pec
 *    deck "Lever Seated Fly", so a search for "pec deck" found stretches.
 *    `GYM_ALIASES` adds the words people say, keyed by catalog id.
 * 2. One lift, two records. The 45 built-in exercises (`seed:<id>`) were made
 *    before the catalog arrived, so "Triceps Cable Pushdown" (seed:12) and the
 *    catalog "Cable Pushdown" are the same movement with split history and
 *    split weight suggestions. `SEED_TWINS` names the exact catalog twin of
 *    each built-in exercise (hand-checked: same movement, same equipment and
 *    attachment; variants such as a V-bar or rope pushdown are NOT twins).
 *
 * How it is used:
 * - Search adds the aliases and hides a twin when its built-in exercise is in
 *   the same result list (one row per lift).
 * - A built-in exercise borrows its twin's picture and instructions.
 * - The app offers "Same lift: merge history" when both records have sets
 *   (user-confirmed, with Undo; nothing is merged silently).
 *
 * Extending it: add pairs here when telemetry or feedback shows a duplicate
 * (feedback reports tagged "exercise", or searches with no pick). Keep each
 * entry an exact match; near-variants belong in `GYM_ALIASES` instead.
 */

/** Built-in exercise id → its catalog twin's external id. */
export const SEED_TWINS: Readonly<Record<number, string>> = {
  1: 'pectorals/barbell-bench-press',
  2: 'glutes/barbell-full-squat',
  3: 'glutes/barbell-deadlift',
  5: 'upper-back/barbell-bent-over-row',
  6: 'lats/pull-up',
  7: 'glutes/barbell-romanian-deadlift',
  8: 'lats/cable-bar-lateral-pulldown',
  9: 'upper-back/cable-seated-row',
  10: 'delts/dumbbell-lateral-raise',
  11: 'biceps/dumbbell-biceps-curl',
  12: 'triceps/cable-pushdown',
  13: 'glutes/sled-45-leg-press',
  15: 'pectorals/dumbbell-incline-bench-press',
  16: 'pectorals/dumbbell-fly',
  18: 'delts/dumbbell-seated-shoulder-press',
  20: 'biceps/barbell-curl',
  21: 'biceps/dumbbell-hammer-curl',
  22: 'triceps/barbell-lying-triceps-extension-skull-crusher',
  24: 'glutes/barbell-front-squat',
  26: 'quads/lever-leg-extension',
  27: 'hamstrings/lever-lying-leg-curl',
  30: 'abs/hanging-leg-raise',
  33: 'upper-back/dumbbell-one-arm-bent-over-row',
  35: 'upper-back/dumbbell-incline-row',
  36: 'traps/barbell-shrug',
  37: 'biceps/barbell-preacher-curl',
  38: 'triceps/barbell-close-grip-bench-press',
  39: 'glutes/barbell-sumo-deadlift',
  42: 'quads/dumbbell-goblet-squat',
  43: 'delts/dumbbell-reverse-fly',
  44: 'forearms/barbell-wrist-curl',
  45: 'lats/chin-up',
};

/** Catalog external id → the built-in exercise it duplicates. */
export const TWIN_OF_CATALOG: ReadonlyMap<string, number> = new Map(Object.entries(SEED_TWINS).map(([seed, ext]) => [ext, Number(seed)]));

/** Words people use at the gym, keyed by catalog external id. */
export const GYM_ALIASES: Readonly<Record<string, readonly string[]>> = {
  'pectorals/lever-seated-fly': ['pec deck', 'pec dec', 'pec fly', 'butterfly', 'machine fly', 'chest fly machine', 'machine chest fly'],
  'delts/lever-seated-reverse-fly': ['reverse pec deck', 'rear delt machine', 'rear delt fly machine'],
  'delts/lever-seated-reverse-fly-parallel-grip': ['reverse pec deck', 'rear delt machine'],
  'pectorals/cable-standing-fly': ['cable fly', 'cable chest fly', 'standing cable fly'],
  'pectorals/cable-middle-fly': ['cable fly', 'cable chest fly'],
  'pectorals/cable-low-fly': ['low to high cable fly', 'low cable fly'],
  'triceps/cable-pushdown': ['tricep pushdown', 'triceps pushdown', 'pressdown'],
  'triceps/cable-pushdown-with-rope-attachment': ['rope pushdown', 'tricep rope pushdown', 'rope pressdown'],
  'triceps/cable-triceps-pushdown-v-bar': ['v bar pushdown', 'v-bar pressdown'],
  'lats/cable-bar-lateral-pulldown': ['lat pulldown', 'pulldown', 'wide grip pulldown'],
  'glutes/sled-45-leg-press': ['leg press', '45 degree leg press'],
  'quads/lever-leg-extension': ['leg extension', 'quad extension'],
  'hamstrings/lever-lying-leg-curl': ['leg curl', 'hamstring curl'],
  'delts/lever-shoulder-press': ['machine shoulder press', 'shoulder press machine'],
  'pectorals/lever-chest-press': ['chest press machine', 'machine chest press'],
  'upper-back/lever-t-bar-row': ['t bar row', 'tbar row'],
  'glutes/barbell-full-squat': ['back squat', 'squat'],
};

/** Extra gym-name aliases for a catalog exercise (none for others). */
export function gymAliasesFor(ref: { externalId?: string | null }): readonly string[] {
  return ref.externalId ? GYM_ALIASES[ref.externalId] ?? [] : [];
}

/** The canonical identity of a lift: twins share one key ("seed:12"). */
export function sameLiftKey(externalId: string | null | undefined): string | null {
  if (!externalId) return null;
  const seed = TWIN_OF_CATALOG.get(externalId);
  return seed !== undefined ? `seed:${seed}` : externalId;
}

/** The other record of the same lift, if one exists (both directions). */
export function twinOf(externalId: string | null | undefined): string | null {
  if (!externalId) return null;
  const m = /^seed:(\d+)$/.exec(externalId);
  if (m) return SEED_TWINS[Number(m[1])] ?? null;
  const seed = TWIN_OF_CATALOG.get(externalId);
  return seed !== undefined ? `seed:${seed}` : null;
}

/**
 * One row per lift in a result list: drop a catalog twin when its built-in
 * exercise is also present. Order is kept.
 */
export function dropTwins<T>(items: readonly T[], externalIdOf: (t: T) => string | null | undefined): T[] {
  const present = new Set(items.map(externalIdOf).filter((x): x is string => !!x));
  return items.filter((t) => {
    const ext = externalIdOf(t);
    const seed = ext ? TWIN_OF_CATALOG.get(ext) : undefined;
    return seed === undefined || !present.has(`seed:${seed}`);
  });
}

function words(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));
}

/**
 * Catalog ids whose gym-name aliases match the query (every query word is a
 * prefix of an alias word). Callers that prefilter in SQL add these ids, so
 * "pec deck" reaches "Lever Seated Fly" before the ranker sees it.
 */
export function gymAliasMatches(query: string): string[] {
  const q = words(query);
  if (!q.length) return [];
  const out: string[] = [];
  for (const [id, aliases] of Object.entries(GYM_ALIASES)) {
    if (aliases.some((a) => {
      const aw = words(a);
      return q.every((w) => aw.some((x) => x.startsWith(w)));
    })) out.push(id);
  }
  return out;
}
