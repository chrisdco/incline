/**
 * A coach's suggestion for one routine (docs/decisions/NEXT-FEATURES.md §4b, table in
 * supabase/coach-suggestions.sql). It carries the routine as the coach saw it and as they would
 * have it. The person's phone compares both with the routine as it is now, line by line, so
 * nothing they changed since is overwritten unasked. The website draws the coach's preview from the same lines.
 */
import { estimateRoutineMinutes, toUnit, unitLabel, type Unit } from '../mcp/tools';
import { MAX_TEMPLATE_NAME, REPS_RANGE } from '../templates/template-edit';
import { MAX_ROUTINE_WARMUPS } from '../templates/warmups';
import { isUuid } from './threads';

/** What the phone needs to add an exercise it doesn't have: one the coach made. */
export interface NewExercise {
  muscle: string | null;
  equipment: string | null;
  pattern: string | null;
  category: string | null;
  compound: boolean;
}

export interface SuggestedRow {
  /** The routine row it is about. A row the coach added has one too, so two phones add it once. */
  id: string;
  /** 'catalog:<id>' or 'custom:<uuid>' of the person coached; null: `make` describes it. */
  ref: string | null;
  name: string;
  make: NewExercise | null;
  sets: number;
  repsMin: number;
  repsMax: number;
  restSeconds: number;
  warmupSets: number;
  notes: string;
  /** The coach's weight for the next time, in kg. null: Incline decides. */
  kg: number | null;
}

export interface Suggestion {
  /** The routine's synced id, and its name when it was sent. */
  routine: string;
  name: string;
  before: SuggestedRow[];
  after: SuggestedRow[];
}

/** As wide as the phone's own editor: a routine someone made there must fit, or it could never get a suggestion. */
export const SUGGEST_SETS = [1, 20] as const;
export const MAX_SUGGEST_ROWS = 60;
const REST = [0, 3600] as const;
const WARMUPS = [0, MAX_ROUTINE_WARMUPS] as const;
const MAX_NOTES = 1000;

export const MAX_REASON = 280;
export const MAX_KG = 1000;
/** After this long without an answer it leaves Home; the inbox keeps it. */
export const HOME_DAYS = 14;

export const SUGGESTION_STATUSES = ['open', 'applied', 'part', 'kept', 'withdrawn', 'replaced'] as const;
export type SuggestionStatus = (typeof SUGGESTION_STATUSES)[number];
export const isSuggestionStatus = (v: unknown): v is SuggestionStatus => SUGGESTION_STATUSES.includes(v as SuggestionStatus);

// ---------- reading what came over the network ----------

const record = (v: unknown) => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
/** A note as someone wrote it, line breaks included. */
const noteText = (v: unknown) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim().slice(0, MAX_NOTES) : '');
const whole = (v: unknown, [lo, hi]: readonly [number, number]) => (typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi ? v : null);
const REF = /^(catalog:.{1,80}|custom:[0-9a-f-]{36})$/i;

export function parseSuggestedRow(value: unknown): SuggestedRow | null {
  const v = record(value);
  if (!v || !isUuid(v.id)) return null;
  const ref = typeof v.ref === 'string' && REF.test(v.ref) ? v.ref : null;
  const make = record(v.make);
  const name = text(v.name, 100);
  const [sets, repsMin, repsMax] = [whole(v.sets, SUGGEST_SETS), whole(v.repsMin, REPS_RANGE), whole(v.repsMax, REPS_RANGE)];
  if ((!ref && !make) || !name || sets === null || repsMin === null || repsMax === null || repsMin > repsMax) return null;
  return {
    id: v.id,
    ref,
    name,
    make: ref || !make ? null : { muscle: text(make.muscle, 40) || null, equipment: text(make.equipment, 40) || null, pattern: text(make.pattern, 40) || null, category: text(make.category, 40) || null, compound: make.compound === true },
    sets,
    repsMin,
    repsMax,
    restSeconds: whole(v.restSeconds, REST) ?? 90,
    warmupSets: whole(v.warmupSets, WARMUPS) ?? 0,
    notes: noteText(v.notes),
    kg: typeof v.kg === 'number' && v.kg > 0 && v.kg <= MAX_KG ? v.kg : null,
  };
}

function parseRows(value: unknown): SuggestedRow[] | null {
  if (!Array.isArray(value) || value.length > MAX_SUGGEST_ROWS) return null;
  const rows = value.map(parseSuggestedRow);
  if (!rows.every((r): r is SuggestedRow => r !== null)) return null;
  return new Set(rows.map((r) => r.id)).size === rows.length ? rows : null;
}

/** null when any of it can't be read: half a suggestion must never be applied. */
export function parseSuggestion(value: unknown): Suggestion | null {
  const v = record(value);
  const name = text(v?.name, MAX_TEMPLATE_NAME);
  const [before, after] = [parseRows(v?.before), parseRows(v?.after)];
  if (!v || !isUuid(v.routine) || !name || !before || !after?.length) return null;
  return { routine: v.routine, name, before, after };
}

// ---------- line by line ----------

/** The routine as it is now. */
export interface CurrentRow extends Omit<SuggestedRow, 'make' | 'kg'> {
  /** When this row was last changed; null: unknown. */
  changedAt: number | null;
}

const FIELDS = ['sets', 'repsMin', 'repsMax', 'restSeconds', 'warmupSets', 'notes'] as const;
type Field = (typeof FIELDS)[number];
type Plan = Pick<SuggestedRow, Field>;

/** What someone did to a line since the coach looked. */
export type Since = 'changed' | 'added' | 'removed';

export interface SuggestionLine {
  /** The row's id; 'order' for the order of the exercises. */
  key: string;
  kind: 'change' | 'add' | 'remove' | 'order';
  name: string;
  /** "4 × 6–8, 60 kg" */
  to: string;
  /** "now 3 × 8–10, 62.5 kg", or what kind of line it is. */
  was: string;
  since: Since | null;
  changedAt: number | null;
}

const range = (r: Plan) => (r.repsMin === r.repsMax ? `${r.repsMin}` : `${r.repsMin}–${r.repsMax}`);
const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
const restText = (s: number) => (s === 0 ? 'no rest' : s % 60 === 0 ? `${s / 60} min rest` : `${s} s rest`);

/** Only the fields that differ, in the words of a routine row. */
function describe(r: Plan, fields: ReadonlySet<Field>, weight: string | null): string {
  const reps = fields.has('repsMin') || fields.has('repsMax');
  return [
    reps ? `${r.sets} × ${range(r)}` : fields.has('sets') ? count(r.sets, 'set') : null,
    weight,
    fields.has('restSeconds') ? restText(r.restSeconds) : null,
    fields.has('warmupSets') ? (r.warmupSets ? count(r.warmupSets, 'warm-up') : 'no warm-ups') : null,
    fields.has('notes') ? (r.notes ? `“${r.notes}”` : 'no note') : null,
  ]
    .filter(Boolean)
    .join(', ');
}

// Notes compare as they travel: a stray space at the end is no change.
const same = (a: Plan, b: Plan, f: Field) => (f === 'notes' ? noteText(a.notes) === noteText(b.notes) : a[f] === b[f]);
const changedFields = (a: Plan, b: Plan) => new Set(FIELDS.filter((f) => !same(a, b, f)));

interface Step {
  line: SuggestionLine;
  from: CurrentRow | null;
  to: SuggestedRow | null;
  fields: ReadonlySet<Field>;
}

/** How weights read, in the reader's unit for that exercise. `usual` is what they would lift next, by row id. */
export interface LineWords {
  /** The coach's, rounded to what the reader can load. */
  coach: (kg: number, ref: string | null) => string;
  /** Their own, as it is. */
  own: (kg: number, ref: string | null) => string;
  usual: (rowId: string) => number | null;
}

function steps(s: Suggestion, current: readonly CurrentRow[], words: LineWords): Step[] {
  const before = new Map(s.before.map((r) => [r.id, r]));
  const now = new Map(current.map((r) => [r.id, r]));
  const taken = new Set<string>();
  const out: Step[] = [];
  const change = (from: CurrentRow, to: SuggestedRow, fields: ReadonlySet<Field>, since: Since | null) => {
    const usual = to.kg === null ? null : words.usual(from.id);
    const kg = to.kg !== null && words.coach(to.kg, from.ref) !== (usual === null ? '' : words.own(usual, from.ref)) ? to.kg : null;
    if (!fields.size && kg === null) return;
    const was = describe(from, fields, kg !== null && usual !== null ? words.own(usual, from.ref) : null);
    out.push({
      line: { key: to.id, kind: 'change', name: from.name, to: describe(to, fields, kg === null ? null : words.coach(kg, from.ref)), was: was ? `now ${was}` : 'Next time', since, changedAt: since ? from.changedAt : null },
      from,
      to: { ...to, kg },
      fields,
    });
  };

  for (const to of s.after) {
    const was = before.get(to.id);
    const cur = now.get(to.id);
    if (was && cur) {
      // Only what the coach changed: the rest of the line stays as the person has it.
      const wanted = changedFields(was, to);
      const left = new Set([...wanted].filter((f) => !same(cur, to, f)));
      change(cur, to, left, [...left].some((f) => !same(cur, was, f)) ? 'changed' : null);
      continue;
    }
    // Added by the coach, unless the person has put the same exercise in since.
    const twin = cur ?? (was ? undefined : current.find((r) => r.ref !== null && r.ref === to.ref && !before.has(r.id) && !taken.has(r.id)));
    if (twin) {
      taken.add(twin.id);
      change(twin, to, changedFields(twin, to), 'added');
      continue;
    }
    // Theirs, unchanged by the coach, and taken out since: nothing to ask.
    if (was && !changedFields(was, to).size && to.kg === null) continue;
    out.push({
      line: { key: to.id, kind: 'add', name: to.name, to: describe(to, new Set<Field>(['repsMin']), to.kg === null ? null : words.coach(to.kg, to.ref)), was: was ? 'Not in your routine' : 'New exercise', since: was ? 'removed' : null, changedAt: null },
      from: null,
      to,
      fields: new Set(FIELDS),
    });
  }

  const kept = new Set(s.after.map((r) => r.id));
  for (const was of s.before) {
    const cur = now.get(was.id);
    if (kept.has(was.id) || !cur) continue;
    const touched = changedFields(was, cur).size > 0;
    out.push({
      line: { key: was.id, kind: 'remove', name: cur.name, to: 'Taken out', was: `now ${describe(cur, new Set<Field>(['repsMin']), null)}`, since: touched ? 'changed' : null, changedAt: touched ? cur.changedAt : null },
      from: cur,
      to: null,
      fields: new Set(),
    });
  }

  const order = (rows: readonly { id: string }[], both: (id: string) => boolean) => rows.map((r) => r.id).filter(both);
  const shared = (id: string) => before.has(id) && kept.has(id) && now.has(id);
  const [was, wanted, is] = [order(s.before, shared), order(s.after, shared), order(current, shared)].map((ids) => ids.join());
  if (was !== wanted && is !== wanted) {
    out.push({
      line: { key: 'order', kind: 'order', name: 'Order', to: 'Moved', was: s.after.filter((r) => shared(r.id)).slice(0, 2).map((r) => r.name).join(', then '), since: is !== was ? 'changed' : null, changedAt: null },
      from: null,
      to: null,
      fields: new Set(),
    });
  }
  return out;
}

/** What to show and tick. Empty: the routine is already like this. */
export function suggestionLines(s: Suggestion, current: readonly CurrentRow[], words: LineWords): SuggestionLine[] {
  return steps(s, current, words).map((x) => x.line);
}

/** Lines the person touched since start switched off. */
export function startsOn(line: SuggestionLine): boolean {
  return line.since === null;
}

/** "You changed this on Tuesday" */
export function sinceText(line: SuggestionLine, now: number, locale?: string): string | null {
  if (line.since === 'added') return 'You added this yourself since';
  if (line.since === 'removed') return 'You took this out since';
  if (line.since === null) return null;
  const at = line.changedAt;
  if (!at) return 'You changed this since';
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000);
  if (days <= 0) return 'You changed this today';
  if (days === 1) return 'You changed this yesterday';
  return `You changed this on ${new Date(at).toLocaleDateString(locale, days < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'long' })}`;
}

export interface NextRow extends SuggestedRow {
  /** Already in the routine; false: added. */
  mine: boolean;
}

/** The routine with only the ticked lines done, in the order it ends up in. */
export function applyLines(s: Suggestion, current: readonly CurrentRow[], words: LineWords, on: ReadonlySet<string>): NextRow[] {
  const chosen = steps(s, current, words).filter((x) => on.has(x.line.key));
  const byRow = new Map(chosen.flatMap((x) => (x.from ? [[x.from.id, x] as const] : [])));
  const rows = current.flatMap((r): NextRow[] => {
    const step = byRow.get(r.id);
    const base: NextRow = { id: r.id, ref: r.ref, name: r.name, make: null, sets: r.sets, repsMin: r.repsMin, repsMax: r.repsMax, restSeconds: r.restSeconds, warmupSets: r.warmupSets, notes: r.notes, kg: null, mine: true };
    if (!step) return [base];
    if (!step.to) return [];
    const { to } = step;
    const next = { ...base, ...Object.fromEntries([...step.fields].map((f) => [f, to[f]])), kg: to.kg };
    // Half a range from each side can end up the wrong way round.
    return [next.repsMin > next.repsMax ? { ...next, repsMin: to.repsMin, repsMax: to.repsMax } : next];
  });
  if (on.has('order') && chosen.some((x) => x.line.key === 'order')) {
    // Only the places the coach's rows hold change hands; the person's own stay where they are.
    const at = new Map(s.after.map((r, i) => [r.id, i]));
    const moving = rows.filter((r) => at.has(r.id)).sort((a, b) => at.get(a.id)! - at.get(b.id)!);
    for (const [i, r] of rows.entries()) if (at.has(r.id)) rows[i] = moving.shift()!;
  }
  for (const x of chosen) {
    if (x.line.kind !== 'add' || !x.to) continue;
    // After the row it follows in the coach's version; first only if it leads rows that are still here; else last.
    const index = s.after.findIndex((r) => r.id === x.to!.id);
    const previous = s.after.slice(0, index).reverse().find((r) => rows.some((n) => n.id === r.id));
    rows.splice(previous ? rows.findIndex((n) => n.id === previous.id) + 1 : s.after.slice(index + 1).some((r) => rows.some((n) => n.id === r.id)) ? 0 : rows.length, 0, { ...x.to, mine: false });
  }
  return rows;
}

/** "About 7 min longer" */
export function minutesText(current: readonly Plan[], next: readonly Plan[]): string {
  const d = estimateRoutineMinutes([...next]) - estimateRoutineMinutes([...current]);
  return d === 0 ? 'Takes as long as now' : `About ${Math.abs(d)} min ${d > 0 ? 'longer' : 'shorter'}`;
}

// ---------- the coach's side ----------

/** One suggestion in "Sent to Sam". */
export interface SentSuggestion {
  id: string;
  title: string;
  total: number;
  taken: number;
  status: SuggestionStatus;
  seen: boolean;
  at: string;
}

export function sentText(s: Pick<SentSuggestion, 'status' | 'seen' | 'taken' | 'total'>): string {
  if (s.status === 'open') return s.seen ? 'Opened' : 'Not opened';
  if (s.status === 'applied') return 'Applied';
  if (s.status === 'part') return `${s.taken} of ${s.total} applied`;
  if (s.status === 'kept') return 'Kept own version';
  return s.status === 'withdrawn' ? 'Taken back' : 'Replaced by a newer one';
}

/** The same, for the person who answered: "3 changes" until then. */
export function answeredText(s: Pick<SentSuggestion, 'status' | 'taken' | 'total'>): string {
  const changes = `${s.total} change${s.total === 1 ? '' : 's'}`;
  if (s.status === 'applied') return `${changes} applied`;
  if (s.status === 'part') return `${s.taken} of ${changes} applied`;
  return s.status === 'kept' ? 'Kept yours' : changes;
}

/** A routine of someone coached, as their page lists it. */
export interface CoachRoutineItem {
  id: string;
  name: string;
  exercises: string[];
}

/** One routine for the editor, in their unit. `last` is their heaviest set last time. */
export interface CoachRoutine {
  id: string;
  name: string;
  /** Who it belongs to. */
  person: string;
  unit: Unit;
  rows: (SuggestedRow & { superset: number | null; muscle: string; last: { kg: number; reps: number } | null })[];
  /** They haven't opened the last suggestion for it: a new one takes its place. */
  waiting: boolean;
}

/** What the editor sends: the server adds who, checks every exercise and mints ids. */
export interface SuggestionDraft {
  reason: string;
  before: SuggestedRow[];
  after: SuggestedRow[];
}

/** The lines as the coach sees them: against the routine they opened, in the person's unit. */
export function draftLines(before: readonly SuggestedRow[], after: SuggestedRow[], unit: Unit): SuggestionLine[] {
  const weight = (kg: number) => `${toUnit(kg, unit)} ${unitLabel(unit)}`;
  const s: Suggestion = { routine: '', name: '', before: [...before], after };
  return suggestionLines(s, before.map((r) => ({ ...r, changedAt: null })), { coach: weight, own: weight, usual: () => null });
}

export function parseSuggestionDraft(value: unknown): SuggestionDraft | null {
  const v = record(value);
  const reason = text(v?.reason, MAX_REASON);
  const [before, after] = [parseRows(v?.before), parseRows(v?.after)];
  return reason && before && after?.length ? { reason, before, after } : null;
}

