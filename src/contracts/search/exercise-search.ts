/**
 * Exercise search, one ranker for every surface (app SQLite, web, MCP, Ask).
 * Pure: callers fetch candidates however they like, then rank here.
 *
 * Pipeline: understand the query → match each field → rank.
 * - Query understanding: normalize, light plural folding, and a vocabulary
 *   that maps gym words onto what the data says ("abs" → core, "pecs" →
 *   chest/pectorals, "db" → dumbbell). Vocabulary alternatives match exactly
 *   only, so "lat" never prefix-matches "lateral raise".
 * - Field cascade (name > alias > muscle > equipment > pattern), AND across
 *   tokens. A final mixed pass lets each token hit a different field
 *   ("dumbbell chest", "cable abs").
 * - Rank: band score + caller boost (recency), ties to the shorter, plainer
 *   name ("Barbell Bench Press" before "Dumbbell Incline Bench Press"), then A–Z.
 *
 * - Signals: a muscle-word query prefers exercises whose primary muscle it is;
 *   stretches and cardio sink unless the query asks for them.
 *
 * Known limits (issue #448): no notion
 * of a staple lift or popularity yet, so ties order by name length and your
 * own recency; the vocabulary is hand-kept.
 */

import { dropTwins, gymAliasesFor, twinOf } from '../catalog/same-lift';

export function normalizeSearchText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Conservative plural folding: ss/us/is endings (press, latissimus) stay.
 * Known miss: "raises" -> "rais"; typo tolerance still matches it.
 */
export function singularize(token: string): string {
  if (token.length <= 3) return token;
  if (/(ss|us|is)$/.test(token)) return token;
  if (token.endsWith('ies') && token.length > 4) return token.slice(0, -3) + 'y';
  if (/(s|x|z|ch|sh)es$/.test(token)) return token.slice(0, -2);
  if (token.endsWith('s')) return token.slice(0, -1);
  return token;
}

export function tokenize(raw: string): string[] {
  const norm = normalizeSearchText(raw);
  if (!norm) return [];
  return norm.split(' ').map(singularize).filter(Boolean);
}

/** Build the stored search blob: name + muscle + equipment + pattern. */
export function buildSearchText(parts: {
  name: string;
  primaryMuscle?: string | null;
  equipment?: string | null;
  pattern?: string | null;
  category?: string | null;
}): string {
  return normalizeSearchText(
    [parts.name, parts.primaryMuscle ?? '', parts.equipment ?? '', parts.pattern ?? '', parts.category ?? ''].join(' '),
  );
}

// ---------------------------------------------------------------- vocabulary

/**
 * Words people type → words the data uses, as groups of singular tokens.
 * Covers both vocabularies in play: the app's muscles (chest, quads, core)
 * and the catalog's (pectorals, quadriceps, upper-back). Any token in a group
 * also searches for the rest of it.
 */
export const MUSCLE_VOCABULARY: readonly (readonly string[])[] = [
  ['core', 'ab', 'abs', 'abdominal', 'oblique', 'midsection', 'waist'],
  ['chest', 'pec', 'pectoral'],
  ['back', 'lat', 'latissimus'],
  ['shoulder', 'delt', 'deltoid'],
  ['quad', 'quadricep'],
  ['hamstring', 'hammy'],
  ['glute', 'gluteus', 'butt'],
  ['calf', 'calve'],
  ['trap', 'trapezius'],
  ['bicep'],
  ['tricep'],
  ['forearm'],
];

export const OTHER_VOCABULARY: readonly (readonly string[])[] = [
  // equipment
  ['dumbbell', 'db'],
  ['barbell', 'bb'],
  ['kettlebell', 'kb'],
  ['bodyweight', 'bw'],
  ['band', 'resistance'],
  // lift shorthand
  ['rdl', 'romanian'],
  ['ohp', 'overhead'],
];

export const SEARCH_VOCABULARY: readonly (readonly string[])[] = [...MUSCLE_VOCABULARY, ...OTHER_VOCABULARY];

const MUSCLE_WORDS: ReadonlySet<string> = new Set(MUSCLE_VOCABULARY.flat().map(singularize));

const ALTS: ReadonlyMap<string, readonly string[]> = (() => {
  const m = new Map<string, string[]>();
  for (const group of SEARCH_VOCABULARY) {
    for (const word of group) {
      const key = singularize(word);
      const rest = group.map(singularize).filter((w) => w !== key);
      m.set(key, [...new Set([...(m.get(key) ?? []), ...rest])]);
    }
  }
  return m;
})();

export interface QueryToken {
  text: string;
  /** Vocabulary alternatives: exact matches only, scored one step below a literal hit. */
  alts: readonly string[];
  /** A muscle word ("abs", "lats"): the user wants exercises for that muscle. */
  muscle: boolean;
}

export function parseQuery(raw: string): QueryToken[] {
  return tokenize(raw).map((text) => ({ text, alts: ALTS.get(text) ?? [], muscle: MUSCLE_WORDS.has(text) }));
}

/** Every token a candidate prefilter should OR over (query tokens + alternatives). */
export function prefilterTerms(raw: string): string[] {
  return [...new Set(parseQuery(raw).flatMap((t) => [t.text, ...t.alts]))];
}

// ---------------------------------------------------------------- matching

/** Damerau-Levenshtein distance (adjacent transposition costs 1). Bounded inputs only. */
export function damerauLevenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const alen = a.length;
  const blen = b.length;
  if (alen === 0) return blen;
  if (blen === 0) return alen;
  const prev = new Array<number>(blen + 1);
  const curr = new Array<number>(blen + 1);
  let prevPrev: number[] = [];
  for (let j = 0; j <= blen; j++) prev[j] = j;
  for (let i = 1; i <= alen; i++) {
    curr[0] = i;
    for (let j = 1; j <= blen; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        curr[j] = Math.min(curr[j], prevPrev[j - 2] + 1);
      }
    }
    prevPrev = [...prev];
    for (let j = 0; j <= blen; j++) prev[j] = curr[j];
  }
  return curr[blen];
}

/** Typo budget by token length: short tokens must nearly match. */
export function typoBudget(token: string): number {
  if (token.length <= 3) return 0;
  if (token.length <= 5) return 1;
  return 2;
}

export type TokenMatchLevel = 'exact' | 'prefix' | 'substring' | 'fuzzy' | 'none';
const LEVEL_RANK: Record<TokenMatchLevel, number> = { none: -1, fuzzy: 0, substring: 1, prefix: 2, exact: 3 };

/** Best match of one query token against a field's tokens. */
export function matchToken(query: string | QueryToken, candidates: readonly string[]): TokenMatchLevel {
  const q = typeof query === 'string' ? { text: query, alts: [] as readonly string[] } : query;
  let best: TokenMatchLevel = 'none';
  for (const c of candidates) {
    let level: TokenMatchLevel = 'none';
    if (c === q.text) level = 'exact';
    else if (c.startsWith(q.text) || q.alts.includes(c)) level = 'prefix';
    else if (c.includes(q.text)) level = 'substring';
    else if (Math.abs(c.length - q.text.length) <= 2 && damerauLevenshtein(q.text, c) <= typoBudget(q.text)) level = 'fuzzy';
    if (LEVEL_RANK[level] > LEVEL_RANK[best]) {
      best = level;
      if (best === 'exact') return best;
    }
  }
  return best;
}

export interface FieldBands {
  exact: number;
  prefix: number;
  substring: number;
  fuzzy: number;
}

const bandFor = (worst: number, b: FieldBands) => (worst === 3 ? b.exact : worst === 2 ? b.prefix : worst === 1 ? b.substring : b.fuzzy);

/** Score query tokens against one field; null when any token misses (AND). */
export function scoreField(query: readonly (string | QueryToken)[], fieldTokens: readonly string[], bands: FieldBands): number | null {
  if (query.length === 0 || fieldTokens.length === 0) return null;
  let worst = 3;
  for (const q of query) {
    const level = matchToken(q, fieldTokens);
    if (level === 'none') return null;
    worst = Math.min(worst, LEVEL_RANK[level]);
  }
  return bandFor(worst, bands);
}

// ---------------------------------------------------------------- ranking

/** A muscle-word query and the exercise's primary muscle is that muscle. */
export const PRIMARY_MUSCLE_SCORE = 90;
/** A muscle-word query that only appears in the name of an exercise for another muscle. */
export const MUSCLE_NAME_ONLY_SCORE = 70;

export const SEARCH_BANDS = {
  name: { exact: 100, prefix: 88, substring: 72, fuzzy: 55 },
  alias: { exact: 94, prefix: 82, substring: 66, fuzzy: 50 },
  muscle: { exact: 48, prefix: 44, substring: 40, fuzzy: 36 },
  /** Each token hit some field ("dumbbell chest"). */
  mixed: { exact: 46, prefix: 42, substring: 38, fuzzy: 34 },
  equipment: { exact: 40, prefix: 36, substring: 32, fuzzy: 28 },
  pattern: { exact: 30, prefix: 27, substring: 24, fuzzy: 20 },
} as const satisfies Record<string, FieldBands>;

export type MatchedOn = 'name' | 'alias' | 'muscle' | 'mixed' | 'equipment' | 'pattern';

/** What the ranker needs from any exercise row, whatever its source. */
export interface SearchDoc {
  name: string;
  aliases?: readonly string[] | null;
  /** Primary first; secondaries after. */
  muscles?: readonly (string | null | undefined)[] | null;
  equipment?: string | null;
  pattern?: string | null;
  /** Catalog category; stretches and cardio sink unless asked for. */
  kind?: string | null;
  /**
   * Catalog / built-in id ("seed:12", "triceps/cable-pushdown"). When given,
   * gym-name aliases are added and a catalog twin of a listed built-in
   * exercise is dropped (contracts/catalog/same-lift).
   */
  externalId?: string | null;
}

/** Categories that aren't lifts; they rank below lifts unless the query names them. */
const NON_LIFT_KINDS: ReadonlySet<string> = new Set(['mobility', 'cardio', 'stretching']);
const NON_LIFT_WORDS: ReadonlySet<string> = new Set(['stretch', 'mobility', 'cardio', 'warm', 'warmup']);
export const NON_LIFT_PENALTY = 15;

/**
 * Interim "staple lift" signal until the catalog carries a curated tier
 * (issue #448): names built around a lift most gyms program get a
 * small lift over oddities, and common equipment over niche. Small enough
 * that match quality and your own recency still decide first.
 */
const STAPLE_LIFTS: readonly (readonly string[])[] = [
  ['crunch'], ['plank'], ['leg', 'raise'], ['ab', 'wheel'], ['russian', 'twist'], ['sit', 'up'], ['woodchopper'],
  ['bench', 'press'], ['chest', 'press'], ['fly'], ['push', 'up'], ['dip'],
  ['lat', 'pulldown'], ['pulldown'], ['pull', 'up'], ['chin', 'up'], ['row'], ['face', 'pull'], ['shrug'],
  ['squat'], ['deadlift'], ['hip', 'thrust'], ['glute', 'bridge'], ['leg', 'press'], ['lunge'], ['split', 'squat'],
  ['leg', 'curl'], ['leg', 'extension'], ['calf', 'raise'],
  ['shoulder', 'press'], ['overhead', 'press'], ['military', 'press'], ['lateral', 'raise'], ['rear', 'delt'],
  ['curl'], ['pushdown'], ['triceps', 'extension'], ['skull', 'crusher'],
].map((l) => l.map(singularize));
const COMMON_EQUIPMENT: ReadonlySet<string> = new Set(['barbell', 'dumbbell', 'cable', 'body weight', 'bodyweight', 'leverage machine', 'machine', 'smith machine', 'ez barbell', 'kettlebell']);
export const STAPLE_BOOST = 6;
export const COMMON_EQUIPMENT_BOOST = 2;

export function stapleBoost(doc: SearchDoc): number {
  const words = tokenize(doc.name);
  const staple = words.length <= 5 && STAPLE_LIFTS.some((lift) => lift.every((w) => words.includes(w)));
  const common = doc.equipment ? COMMON_EQUIPMENT.has(doc.equipment.toLowerCase()) : false;
  return (staple ? STAPLE_BOOST : 0) + (common ? COMMON_EQUIPMENT_BOOST : 0);
}

export interface Ranked<T> {
  item: T;
  score: number;
  matchedOn: MatchedOn;
}

/** Recency boost (the Hevy move): top-10 recent +12, the rest +6; -1 = never. */
export function recencyBonus(index: number): number {
  if (index < 0) return 0;
  return index < 10 ? 12 : 6;
}

export function scoreDoc(query: readonly QueryToken[], doc: SearchDoc): { score: number; matchedOn: MatchedOn } | null {
  if (query.length === 0) return null;
  const name = tokenize(doc.name);
  const hit = scoreField(query, name, SEARCH_BANDS.name);
  // "abs", "back": the user wants exercises for that muscle. One that trains it
  // as the primary muscle beats one that only has the word in its name
  // ("Barbell Full Squat Back Pov" for "back").
  if (query.every((t) => t.muscle)) {
    const primary = tokenize(doc.muscles?.[0] ?? '');
    const trainsIt = query.every((t) => primary.includes(t.text) || t.alts.some((a) => primary.includes(a)));
    if (trainsIt) return hit != null && hit > PRIMARY_MUSCLE_SCORE ? { score: hit, matchedOn: 'name' } : { score: PRIMARY_MUSCLE_SCORE, matchedOn: 'muscle' };
    if (hit != null) return { score: Math.min(hit, MUSCLE_NAME_ONLY_SCORE), matchedOn: 'name' };
  }
  if (hit != null) return { score: hit, matchedOn: 'name' };
  for (const alias of doc.aliases ?? []) {
    const a = scoreField(query, tokenize(alias), SEARCH_BANDS.alias);
    if (a != null) return { score: a, matchedOn: 'alias' };
  }
  const muscles = tokenize((doc.muscles ?? []).filter(Boolean).join(' '));
  const m = scoreField(query, muscles, SEARCH_BANDS.muscle);
  if (m != null) return { score: m, matchedOn: 'muscle' };
  const equipment = tokenize(doc.equipment ?? '');
  const pattern = tokenize(doc.pattern ?? '');
  if (query.length > 1) {
    const all = [...name, ...(doc.aliases ?? []).flatMap(tokenize), ...muscles, ...equipment, ...pattern];
    const mixed = scoreField(query, all, SEARCH_BANDS.mixed);
    if (mixed != null) return { score: mixed, matchedOn: 'mixed' };
  }
  const e = scoreField(query, equipment, SEARCH_BANDS.equipment);
  if (e != null) return { score: e, matchedOn: 'equipment' };
  const p = scoreField(query, pattern, SEARCH_BANDS.pattern);
  if (p != null) return { score: p, matchedOn: 'pattern' };
  return null;
}

/**
 * Rank items for a query. Misses are dropped; an empty query returns every
 * item in input order with score 0. `boost` adds to the band score (recency).
 */
export function rankSearch<T>(
  rawQuery: string,
  items: readonly T[],
  toDoc: (item: T) => SearchDoc,
  boost?: (item: T) => number,
): Ranked<T>[] {
  const query = parseQuery(rawQuery);
  if (query.length === 0) return dropTwins(items, (item) => toDoc(item).externalId).map((item) => ({ item, score: 0, matchedOn: 'name' as const }));
  const wantsNonLift = query.some((t) => NON_LIFT_WORDS.has(t.text));
  const out: (Ranked<T> & { words: number; name: string })[] = [];
  const docs = new Map<T, SearchDoc>();
  for (const item of items) docs.set(item, toDoc(item));
  // One row per lift: a catalog twin drops when its built-in exercise is listed.
  const listed = dropTwins(items, (item) => docs.get(item)!.externalId);
  // A built-in answers to its dropped twin's name and gym names too.
  const twinNames = new Map<string, string[]>();
  for (const d of docs.values()) {
    const twin = d.externalId && !d.externalId.startsWith('seed:') ? twinOf(d.externalId) : null;
    if (twin) twinNames.set(twin, [d.name, ...gymAliasesFor(d)]);
  }
  for (const item of listed) {
    const raw = docs.get(item)!;
    const extra = [...gymAliasesFor(raw), ...(raw.externalId ? twinNames.get(raw.externalId) ?? [] : [])];
    const doc = extra.length ? { ...raw, aliases: [...(raw.aliases ?? []), ...extra] } : raw;
    const hit = scoreDoc(query, doc);
    if (!hit) continue;
    const penalty = !wantsNonLift && doc.kind && NON_LIFT_KINDS.has(doc.kind.toLowerCase()) ? NON_LIFT_PENALTY : 0;
    out.push({ item, score: hit.score + stapleBoost(doc) + (boost?.(item) ?? 0) - penalty, matchedOn: hit.matchedOn, words: tokenize(doc.name).length, name: doc.name });
  }
  out.sort((a, b) => b.score - a.score || a.words - b.words || a.name.localeCompare(b.name));
  return out.map(({ item, score, matchedOn }) => ({ item, score, matchedOn }));
}
