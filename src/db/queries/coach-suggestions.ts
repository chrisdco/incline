/**
 * A coach's suggestions on this phone (src/contracts/people/suggestions.ts has
 * the rules). Applying one is a single write: the routine, a saved version to
 * go back to, the coach's weights, and the answer that still has to be sent.
 */
import {
  applyLines,
  HOME_DAYS,
  isSuggestionStatus,
  parseSuggestion,
  suggestionLines,
  type CurrentRow,
  type LineWords,
  type NextRow,
  type Suggestion,
  type SuggestionLine,
  type SuggestionStatus,
} from '@/contracts/people/suggestions';
import { gymIncrement } from '@/coaching/plates';
import { estimateRoutineMinutes } from '@/contracts/mcp/tools';
import { loadSteps, stepAt, type StepPrefs } from '@/contracts/coaching/load-step';
import { formatWeight } from '@/db/calc';
import { displayToKg, kgToDisplay, resolveWeightUnit } from '@/lib/units';
import { exerciseRefKeyFromRow } from '@/sync/exercise-ref';

import { openDatabase } from '../client';
import type { Unit } from '../types';
import { mutate, type DbTable, type Tx } from '../write';
import { parseAnswer, type CoachAnswer, type CoachLoad } from './coach-loads';
import { getTemplateSuggestions, resolveGym } from './coaching/suggestions';
import { insertCustomExercise } from './exercises';
import { restoreVersionIn, saveTemplateVersion, VERSION_TABLES } from './routine-versions';
import { describe, findExercises } from './shared-routines';
import { enqueueTemplateExerciseUpsert, enqueueTemplateUpsert, insertTemplateWithExercises, softDeleteCustomTemplate } from './templates';

type Gym = Parameters<typeof gymIncrement>[0];
type Reader = Pick<Tx, 'getAllAsync' | 'getFirstAsync'>;
const MINE: readonly DbTable[] = ['coach_suggestions'];
const APPLY_TABLES: readonly DbTable[] = [...VERSION_TABLES, ...MINE, 'exercises', 'exercise_aliases', 'exercise_secondary_muscles', 'exercise_instructions'];
const DAY_MS = 86_400_000;

interface Row {
  id: string;
  from_name: string;
  target: string;
  title: string;
  reason: string;
  body: string;
  total: number;
  status: string;
  taken: number;
  answer: string | null;
  seen: number;
  created_at: number;
  waiting: 'seen' | 'answer' | null;
  changed_at: number;
}

/** One suggestion as Home and the review screen name it. */
export interface CoachSuggestion {
  id: string;
  from: string;
  title: string;
  reason: string;
  total: number;
  status: SuggestionStatus;
  taken: number;
  at: number;
  /** The routine here, or null when it is gone. */
  templateId: number | null;
}

const statusOf = (s: string): SuggestionStatus => (isSuggestionStatus(s) ? s : 'withdrawn');

/** Waiting for an answer, newest first; after two weeks only the inbox still has it. */
export async function listOpenSuggestions(now = Date.now()): Promise<CoachSuggestion[]> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<Row & { template_id: number | null }>(
    `SELECT s.*, t.id AS template_id FROM coach_suggestions s
     LEFT JOIN workout_templates t ON t.uuid = s.target AND t.deleted_at IS NULL
     WHERE s.status = 'open' AND s.created_at > ? ORDER BY s.created_at DESC`,
    now - HOME_DAYS * DAY_MS,
  );
  return rows.map(toSuggestion);
}

/** Everything asked since a day, newest first, but not what the coach took back or replaced. */
export async function listSuggestionsSince(since: number): Promise<CoachSuggestion[]> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<Row>(
    `SELECT * FROM coach_suggestions WHERE status IN ('open', 'applied', 'part', 'kept') AND created_at >= ? ORDER BY created_at DESC LIMIT 20`,
    since,
  );
  return rows.map((r) => toSuggestion({ ...r, template_id: null }));
}

const toSuggestion = (r: Row & { template_id: number | null }): CoachSuggestion => ({
  id: r.id, from: r.from_name, title: r.title, reason: r.reason, total: r.total, status: statusOf(r.status), taken: r.taken, at: r.created_at, templateId: r.template_id,
});

// ---------- looking and applying ----------

export interface LoadPrefs {
  unit: Unit;
  exerciseWeightUnits: Readonly<Record<string, Unit>>;
  steps: StepPrefs;
  /** The gym's plates; `look` reads them. */
  gym?: Gym;
}

/** The coach's weight as this person can load it: their unit, their step. */
export function loadableKg(kg: number, ref: string | null, prefs: LoadPrefs): number {
  const unit = resolveWeightUnit(prefs.exerciseWeightUnits, ref, prefs.unit);
  const step = stepAt(unit, loadSteps({ own: ref ? prefs.steps.exerciseWeightSteps?.[ref] : null, gym: gymIncrement(prefs.gym, unit) }));
  const shown = Math.round(kgToDisplay(kg, unit) / step) * step;
  return shown > 0 ? displayToKg(shown, unit) : kg;
}

const wordsFor = (prefs: LoadPrefs, usual: ReadonlyMap<string, number>): LineWords => ({
  coach: (kg, ref) => formatWeight(loadableKg(kg, ref, prefs), resolveWeightUnit(prefs.exerciseWeightUnits, ref, prefs.unit)),
  own: (kg, ref) => formatWeight(kg, resolveWeightUnit(prefs.exerciseWeightUnits, ref, prefs.unit)),
  usual: (id) => usual.get(id) ?? null,
});

interface StoredRow extends CurrentRow {
  localId: number;
  exerciseId: number;
  superset: number | null;
}

async function currentRows(db: Reader, templateId: number): Promise<StoredRow[]> {
  const rows = await db.getAllAsync<{
    id: number; uuid: string | null; exercise_id: number; name: string; is_custom: number; ex_uuid: string | null; external_id: string | null;
    target_sets: number; target_reps_min: number; target_reps_max: number; rest_seconds: number; warmup_sets: number | null; notes: string | null; superset_group: number | null; updated_at: number | null;
  }>(
    `SELECT te.*, e.name, e.is_custom, e.uuid AS ex_uuid, e.external_id
     FROM template_exercises te JOIN exercises e ON e.id = te.exercise_id
     WHERE te.template_id = ? AND te.deleted_at IS NULL ORDER BY te.sort_order, te.id`,
    templateId,
  );
  return rows.map((r) => ({
    localId: r.id,
    exerciseId: r.exercise_id,
    superset: r.superset_group,
    // A row the coach never saw keeps its place whatever it is called.
    id: r.uuid ?? `local-${r.id}`,
    ref: exerciseRefKeyFromRow(r.exercise_id, { is_custom: r.is_custom, uuid: r.ex_uuid, external_id: r.external_id }),
    name: r.name,
    sets: r.target_sets,
    repsMin: r.target_reps_min,
    repsMax: r.target_reps_max,
    restSeconds: r.rest_seconds,
    warmupSets: r.warmup_sets ?? 0,
    notes: r.notes ?? '',
    changedAt: r.updated_at,
  }));
}

export interface SuggestionLook {
  suggestion: CoachSuggestion;
  /** Null when this app can't read it, or the routine is gone and it would be saved as a new one. */
  body: Suggestion | null;
  current: CurrentRow[];
  /** What they would lift next, by row. */
  usual: Record<string, number>;
  gym: Gym;
  /** Plans the routine is used in, by name. */
  plans: string[];
  /** A workout of this routine is open right now. */
  training: boolean;
}

/** null: this phone doesn't have it. */
export async function lookAtSuggestion(id: string, prefs: LoadPrefs): Promise<SuggestionLook | null> {
  const db = await openDatabase();
  const row = await db.getFirstAsync<Row & { template_id: number | null }>(
    `SELECT s.*, t.id AS template_id FROM coach_suggestions s
     LEFT JOIN workout_templates t ON t.uuid = s.target AND t.deleted_at IS NULL WHERE s.id = ?`,
    id,
  );
  if (!row) return null;
  const templateId = row.template_id;
  const base = { suggestion: toSuggestion(row), body: readBody(row.body), gym: await resolveGym(null) };
  if (templateId === null) return { ...base, current: [], usual: {}, plans: [], training: false };
  const [current, next, plans, open] = await Promise.all([
    currentRows(db, templateId),
    getTemplateSuggestions(templateId, prefs.unit, prefs.exerciseWeightUnits, { steps: prefs.steps }),
    db.getAllAsync<{ name: string }>(
      `SELECT DISTINCT p.name FROM program_workouts pw JOIN programs p ON p.id = pw.program_id
       WHERE pw.template_id = ? AND pw.deleted_at IS NULL AND p.deleted_at IS NULL ORDER BY p.id`,
      templateId,
    ),
    db.getFirstAsync<{ id: number }>('SELECT id FROM workout_logs WHERE template_id = ? AND ended_at IS NULL AND deleted_at IS NULL', templateId),
  ]);
  const weights = new Map(next.map((s) => [s.exerciseId, s.weight]));
  const usual = Object.fromEntries(current.flatMap((r) => ((weights.get(r.exerciseId) ?? 0) > 0 ? [[r.id, weights.get(r.exerciseId)!]] : [])));
  return { ...base, current, usual, plans: plans.map((p) => p.name), training: open !== null };
}

function readBody(json: string): Suggestion | null {
  try {
    return parseSuggestion(JSON.parse(json));
  } catch {
    return null;
  }
}

type Looked = Pick<SuggestionLook, 'current' | 'usual' | 'gym'>;
const lookWords = (look: Looked, prefs: LoadPrefs) => wordsFor({ ...prefs, gym: look.gym }, new Map(Object.entries(look.usual)));
export const linesOf = (body: Suggestion, look: Looked, prefs: LoadPrefs): SuggestionLine[] =>
  suggestionLines(body, look.current, lookWords(look, prefs));
export const rowsWith = (body: Suggestion, look: Looked, prefs: LoadPrefs, on: ReadonlySet<string>): NextRow[] =>
  applyLines(body, look.current, lookWords(look, prefs), on);

export interface Applied {
  id: string;
  templateId: number;
  /** The version to go back to; null when only weights changed. */
  versionId: number | null;
  /** The routine was gone, so this made a new one. */
  created: boolean;
}

/**
 * The ticked lines, on the routine as it is at this moment. null: there was
 * nothing left to answer (another phone was first, or it was taken back).
 */
export async function applySuggestion(id: string, on: ReadonlySet<string>, usual: Record<string, number>, settings: LoadPrefs): Promise<Applied | null> {
  const prefs = { ...settings, gym: await resolveGym(null) };
  return mutate(APPLY_TABLES, async (tx) => {
    const row = await tx.getFirstAsync<Row>("SELECT * FROM coach_suggestions WHERE id = ? AND status = 'open'", id);
    const body = row && readBody(row.body);
    if (!row || !body) return null;
    const template = await tx.getFirstAsync<{ id: number }>('SELECT id FROM workout_templates WHERE uuid = ? AND deleted_at IS NULL', row.target);
    const current = template ? await currentRows(tx, template.id) : [];
    const words = wordsFor(prefs, new Map(Object.entries(usual)));
    const lines = template ? suggestionLines(body, current, words) : [];
    const chosen = lines.filter((l) => on.has(l.key));
    const next = template ? applyLines(body, current, words, on) : body.after.map((r): NextRow => ({ ...r, mine: false }));
    const exercises = await exercisesFor(tx, next, current);

    let templateId = template?.id ?? 0;
    let versionId: number | null = null;
    if (!template) {
      templateId = await insertTemplateWithExercises(tx, body.name, '', null, estimateRoutineMinutes(next), next.map((r, i) => ({
        exerciseId: exercises[i]!, targetSets: r.sets, targetRepsMin: r.repsMin, targetRepsMax: r.repsMax, restSeconds: r.restSeconds, warmupSets: r.warmupSets, notes: r.notes, supersetGroup: null,
      })));
    } else if (chosen.some((l) => l.kind !== 'change') || next.some((r) => differs(r, current))) {
      versionId = await saveTemplateVersion(tx, templateId, 'coach');
      await writeRows(tx, templateId, next, exercises, current);
    }

    const refs = await refsOf(tx, exercises);
    const answer: CoachAnswer = {
      at: Date.now(),
      loads: next.flatMap((r, i) => {
        const ref = refs.get(exercises[i]!);
        return r.kg !== null && ref ? [{ ref, kg: loadableKg(r.kg, ref, prefs) }] : [];
      }),
      off: [],
    };
    const left = lines.length - chosen.length;
    await setAnswer(tx, id, left > 0 ? 'part' : 'applied', left > 0 ? Math.max(1, row.total - left) : row.total, answer);
    return { id, templateId, versionId, created: !template };
  });
}

const differs = (r: NextRow, current: readonly CurrentRow[]) => {
  const c = current.find((x) => x.id === r.id);
  return !c || c.sets !== r.sets || c.repsMin !== r.repsMin || c.repsMax !== r.repsMax || c.restSeconds !== r.restSeconds || c.warmupSets !== r.warmupSets || c.notes !== r.notes;
};

/** The exercise here for every row; one I don't have is added under the coach's name for it. */
async function exercisesFor(tx: Tx, next: readonly NextRow[], current: readonly StoredRow[]): Promise<number[]> {
  const known = new Map(current.map((r) => [r.id, r.exerciseId]));
  const mineByUuid = new Map<string, number>();
  const uuids = next.flatMap((r) => (!r.mine && r.ref?.startsWith('custom:') ? [r.ref.slice(7)] : []));
  if (uuids.length) {
    const found = await tx.getAllAsync<{ id: number; uuid: string }>(`SELECT id, uuid FROM exercises WHERE deleted_at IS NULL AND uuid IN (${uuids.map(() => '?').join(',')})`, ...uuids);
    for (const e of found) mineByUuid.set(e.uuid, e.id);
  }
  const wanted = next.map((r) => ({
    name: r.name,
    plan: { ref: r.ref?.startsWith('catalog:') ? r.ref.slice(8) : null, ...(r.make ?? { muscle: null, equipment: null, pattern: null, category: null, compound: false }), restSeconds: null, warmups: 0, superset: null },
  }));
  const added = next.map((r, i) => (r.mine || (r.ref?.startsWith('custom:') && mineByUuid.has(r.ref.slice(7))) ? null : i)).filter((i): i is number => i !== null);
  const found = added.length ? await findExercises(tx, added.map((i) => wanted[i]!)) : [];
  const out: number[] = [];
  for (const [i, r] of next.entries()) {
    const id = r.mine ? known.get(r.id) : r.ref?.startsWith('custom:') ? mineByUuid.get(r.ref.slice(7)) : undefined;
    out.push(id ?? found[added.indexOf(i)] ?? (await insertCustomExercise(tx, describe(wanted[i]!))));
  }
  return out;
}

async function refsOf(tx: Tx, ids: readonly number[]): Promise<Map<number, string>> {
  const rows = await tx.getAllAsync<{ id: number; is_custom: number; uuid: string | null; external_id: string | null }>(
    `SELECT id, is_custom, uuid, external_id FROM exercises WHERE id IN (${ids.map(() => '?').join(',')})`,
    ...ids,
  );
  return new Map(rows.flatMap((r) => { const ref = exerciseRefKeyFromRow(r.id, r); return ref ? [[r.id, ref] as const] : []; }));
}

/** Touches only the rows that change, so "you changed this on Tuesday" stays true for the rest. */
async function writeRows(tx: Tx, templateId: number, next: readonly NextRow[], exercises: readonly number[], current: readonly StoredRow[]): Promise<void> {
  const now = Date.now();
  const byId = new Map(current.map((r, i) => [r.id, { ...r, place: i }]));
  const kept = new Set(next.map((r) => r.id));
  for (const r of current) {
    if (kept.has(r.id)) continue;
    await tx.runAsync('UPDATE template_exercises SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, r.localId);
    await enqueueTemplateExerciseUpsert(tx, r.localId);
  }
  // One left of a pair is no superset any more.
  const partners = new Map<number, number>();
  for (const r of next) {
    const group = byId.get(r.id)?.superset;
    if (group != null) partners.set(group, (partners.get(group) ?? 0) + 1);
  }
  for (const [i, r] of next.entries()) {
    const was = r.mine ? byId.get(r.id) : undefined;
    const superset = was?.superset != null && partners.get(was.superset)! > 1 ? was.superset : null;
    if (was) {
      if (!differs(r, current) && was.place === i && was.superset === superset) continue;
      await tx.runAsync(
        `UPDATE template_exercises SET sort_order = ?, target_sets = ?, target_reps_min = ?, target_reps_max = ?, rest_seconds = ?, warmup_sets = ?, notes = ?, superset_group = ?, updated_at = ? WHERE id = ?`,
        i, r.sets, r.repsMin, r.repsMax, r.restSeconds, r.warmupSets, r.notes, superset, now, was.localId,
      );
      await enqueueTemplateExerciseUpsert(tx, was.localId);
      continue;
    }
    // Under the coach's id for it, so a second phone doesn't add it again; one taken out before comes back.
    const gone = await tx.getFirstAsync<{ id: number }>('SELECT id FROM template_exercises WHERE uuid = ?', r.id);
    if (gone) {
      await tx.runAsync(
        `UPDATE template_exercises SET template_id = ?, exercise_id = ?, sort_order = ?, target_sets = ?, target_reps_min = ?, target_reps_max = ?, rest_seconds = ?, warmup_sets = ?, notes = ?, superset_group = NULL, deleted_at = NULL, updated_at = ? WHERE id = ?`,
        templateId, exercises[i]!, i, r.sets, r.repsMin, r.repsMax, r.restSeconds, r.warmupSets, r.notes, now, gone.id,
      );
      await enqueueTemplateExerciseUpsert(tx, gone.id);
      continue;
    }
    const res = await tx.runAsync(
      `INSERT INTO template_exercises (template_id, exercise_id, sort_order, target_sets, target_reps_min, target_reps_max, rest_seconds, warmup_sets, notes, uuid, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      templateId, exercises[i]!, i, r.sets, r.repsMin, r.repsMax, r.restSeconds, r.warmupSets, r.notes, r.id, now,
    );
    await enqueueTemplateExerciseUpsert(tx, res.lastInsertRowId);
  }
  await tx.runAsync('UPDATE workout_templates SET updated_at = ? WHERE id = ?', now, templateId);
  await enqueueTemplateUpsert(tx, templateId);
}

/** Right after applying: the routine as it was, and the suggestion open again. */
export async function undoSuggestion(a: Applied): Promise<void> {
  await mutate(APPLY_TABLES, async (tx) => {
    if (a.created) await softDeleteCustomTemplate(tx, a.templateId);
    else if (a.versionId !== null && !(await restoreVersionIn(tx, a.versionId))) throw new Error('Nothing to go back to');
    await setAnswer(tx, a.id, 'open', 0, UNDONE);
  });
}

/** "Keep mine". */
export async function keepMine(id: string): Promise<void> {
  await mutate(MINE, async (tx) => {
    const row = await tx.getFirstAsync<Row>("SELECT * FROM coach_suggestions WHERE id = ? AND status = 'open'", id);
    if (row) await setAnswer(tx, id, 'kept', 0, row.waiting === 'answer' && isUndone(row.answer) ? UNDONE : null);
  });
}

/**
 * Goes along when this phone takes back what it applied. Without it the server
 * leaves an applied one alone: "keep mine" from a phone that hadn't heard.
 */
const UNDONE = { undone: true } as const;
const isUndone = (json: string | null) => json === JSON.stringify(UNDONE);

async function setAnswer(tx: Tx, id: string, status: SuggestionStatus, taken: number, answer: CoachAnswer | typeof UNDONE | null): Promise<void> {
  await tx.runAsync(
    "UPDATE coach_suggestions SET status = ?, taken = ?, answer = ?, seen = 1, waiting = 'answer', changed_at = ? WHERE id = ?",
    status, taken, answer && JSON.stringify(answer), Date.now(), id,
  );
}

export async function markSuggestionSeen(id: string): Promise<void> {
  const db = await openDatabase();
  if (!(await db.getFirstAsync('SELECT id FROM coach_suggestions WHERE id = ? AND seen = 0', id))) return;
  await mutate(MINE, async (tx) => {
    await tx.runAsync("UPDATE coach_suggestions SET seen = 1, waiting = COALESCE(waiting, 'seen'), changed_at = ? WHERE id = ? AND seen = 0", Date.now(), id);
  });
}

// ---------- the coach's weight in a workout ----------

/** "Use 62.5 kg": Incline's weight after all, on every phone. */
export async function dropCoachLoad(load: Pick<CoachLoad, 'suggestion' | 'ref'>): Promise<void> {
  await mutate(MINE, async (tx) => {
    const row = await tx.getFirstAsync<Row>('SELECT * FROM coach_suggestions WHERE id = ?', load.suggestion);
    const answer = parseAnswer(row?.answer ?? null);
    if (!row || !answer || answer.off.includes(load.ref)) return;
    await setAnswer(tx, row.id, statusOf(row.status), row.taken, { ...answer, off: [...answer.off, load.ref] });
  });
}

// ---------- to and from the server ----------

/** Columns this phone reads (own rows only, RLS). */
export const SUGGESTION_COLUMNS = 'id, from_name, target, title, reason, body, total, status, taken, answer, seen_at, created_at';

export type ServerSuggestion = {
  id: string; from_name: string; target: string; title: string; reason: string; body: unknown; total: number;
  status: string; taken: number; answer: unknown; seen_at: string | null; created_at: string;
};

export async function suggestionsToSend(): Promise<{ id: string; status: string; taken: number; answer: unknown; changedAt: number }[]> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<Row>('SELECT * FROM coach_suggestions WHERE waiting IS NOT NULL ORDER BY changed_at');
  return rows.map((r) => ({ id: r.id, status: r.waiting === 'seen' ? 'seen' : r.status, taken: r.taken, answer: r.waiting !== 'answer' ? null : isUndone(r.answer) ? UNDONE : parseAnswer(r.answer), changedAt: r.changed_at }));
}

/** The server's word on one: the state it is in, or 'gone'. Something done meanwhile keeps waiting. */
export async function suggestionSent(id: string, changedAt: number, status: string): Promise<void> {
  await mutate(MINE, async (tx) => {
    if (status === 'gone') await tx.runAsync('DELETE FROM coach_suggestions WHERE id = ?', id);
    else if (isSuggestionStatus(status)) await tx.runAsync('UPDATE coach_suggestions SET status = ?, waiting = NULL WHERE id = ? AND changed_at = ?', status, id, changedAt);
  });
}

/** The server gives keys back in its own order; written one way, the same answer reads as the same. */
const oneForm = (answer: unknown) => {
  const a = parseAnswer(JSON.stringify(answer ?? null));
  return a && JSON.stringify(a);
};

/** What the server has now takes the place of everything here that isn't waiting to be sent. */
export async function saveSuggestions(list: readonly ServerSuggestion[]): Promise<void> {
  const db = await openDatabase();
  const had = await db.getAllAsync<Row>('SELECT * FROM coach_suggestions');
  const mine = new Map(had.map((r) => [r.id, r]));
  const fresh = list.map((s) => ({ ...s, body: JSON.stringify(s.body), answer: oneForm(s.answer), seen: s.seen_at ? 1 : 0, at: Date.parse(s.created_at) || 0 }));
  const same = (s: (typeof fresh)[number]) => {
    const r = mine.get(s.id);
    return !!r && (r.waiting !== null || (r.status === s.status && r.answer === s.answer && r.seen === s.seen && r.taken === s.taken));
  };
  const news = fresh.filter((s) => !same(s));
  const gone = had.filter((r) => r.waiting === null && !fresh.some((s) => s.id === r.id));
  // Nearly always nothing: then no screen has to read again.
  if (!news.length && !gone.length) return;
  await mutate(MINE, async (tx) => {
    for (const r of gone) await tx.runAsync('DELETE FROM coach_suggestions WHERE id = ? AND waiting IS NULL', r.id);
    for (const s of news) {
      await tx.runAsync(
        `INSERT INTO coach_suggestions (id, from_name, target, title, reason, body, total, status, taken, answer, seen, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET status = excluded.status, taken = excluded.taken, answer = excluded.answer, seen = excluded.seen WHERE waiting IS NULL`,
        s.id, s.from_name, s.target, s.title, s.reason, s.body, s.total, s.status, s.taken, s.answer, s.seen, s.at,
      );
    }
  });
}
