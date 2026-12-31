import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

import { refKey, type ExerciseCandidate } from '../_shared/contracts/mcp/tools.ts';
import {
  draftLines,
  parseSuggestion,
  type CoachRoutine,
  type CoachRoutineItem,
  type SentSuggestion,
  type SuggestedRow,
  type Suggestion,
  type SuggestionDraft,
} from '../_shared/contracts/people/suggestions.ts';
import { customRows, metaFor, profile, recentSets, rowRef, type RefCols } from '../incline-mcp/data.ts';

/**
 * The routines of someone coached, and a coach's changes to one of them
 * (contracts/people/suggestions, coach-suggestions.sql). The caller has
 * checked the link and that it allows suggesting changes.
 */
const MAX_ROUTINES = 100;
const SENT_SHOWN = 8;
/** The table's own limit. */
const MAX_TOTAL = 61;
const ROW = 'id, template_id, ref_type, catalog_external_id, user_exercise_id, sort_order, target_sets, target_reps_min, target_reps_max, rest_seconds, warmup_sets, superset_group';

interface RoutineRow extends RefCols {
  id: string;
  template_id: string;
  target_sets: number;
  target_reps_min: number;
  target_reps_max: number;
  rest_seconds: number;
  warmup_sets: number | null;
  superset_group: number | null;
}

const must = <T>(res: { data: T | null; error: unknown }): T => {
  if (res.error || res.data === null) throw new Error('routines');
  return res.data;
};

export async function coachRoutines(db: SupabaseClient, userId: string): Promise<CoachRoutineItem[]> {
  const templates = must(await db.from('user_templates').select('id, name').eq('user_id', userId).is('deleted_at', null).order('name').limit(MAX_ROUTINES)) as { id: string; name: string }[];
  if (!templates.length) return [];
  const rows = must(
    await db.from('user_template_exercises').select(ROW).eq('user_id', userId).is('deleted_at', null).in('template_id', templates.map((t) => t.id)).order('sort_order'),
  ) as unknown as RoutineRow[];
  const meta = await metaFor({ db, userId }, rows);
  return templates.map((t) => ({
    id: t.id,
    name: t.name,
    exercises: rows.filter((r) => r.template_id === t.id).map((r) => nameOf(meta, r)),
  }));
}

const nameOf = (meta: Map<string, ExerciseCandidate>, r: RefCols) => {
  const ref = rowRef(r);
  return (ref && meta.get(refKey(ref))?.name) ?? 'Unknown exercise';
};

/** null: not theirs, or deleted. `lifts`: they share their training, so what they lifted last may show. Notes never leave them. */
export async function coachRoutine(db: SupabaseClient, coachId: string, userId: string, id: string, lifts: boolean): Promise<Omit<CoachRoutine, 'person'> | null> {
  const ctx = { db, userId };
  const [template, list, { unit }, recent, open] = await Promise.all([
    db.from('user_templates').select('name').eq('user_id', userId).eq('id', id).is('deleted_at', null).maybeSingle(),
    db.from('user_template_exercises').select(ROW).eq('user_id', userId).eq('template_id', id).is('deleted_at', null).order('sort_order'),
    profile(ctx),
    lifts ? recentSets(ctx) : null,
    db.from('coach_suggestions').select('id').eq('from_user', coachId).eq('to_user', userId).eq('target', id).eq('status', 'open').is('seen_at', null).limit(1),
  ]);
  if (template.error) throw new Error('routines');
  if (!template.data) return null;
  const rows = must(list) as unknown as RoutineRow[];
  const meta = await metaFor(ctx, rows);
  // The heaviest working set of the newest workout with the exercise in it.
  const last = new Map<string, { at: string; kg: number; reps: number }>();
  for (const s of recent?.sets ?? []) {
    const ref = rowRef(s);
    if (!ref || s.weight <= 0 || (s.set_type ?? 'working') !== 'working') continue;
    const was = last.get(refKey(ref));
    if (!was || s.startedAt > was.at || (s.startedAt === was.at && s.weight > was.kg)) last.set(refKey(ref), { at: s.startedAt, kg: s.weight, reps: s.reps });
  }
  return {
    id,
    name: (template.data as { name: string }).name,
    unit,
    waiting: must(open).length > 0,
    rows: rows.flatMap((r) => {
      const ref = rowRef(r);
      if (!ref) return [];
      const key = refKey(ref);
      const best = last.get(key);
      return [{
        id: r.id,
        ref: key,
        name: nameOf(meta, r),
        make: null,
        sets: r.target_sets,
        repsMin: r.target_reps_min,
        repsMax: r.target_reps_max,
        restSeconds: r.rest_seconds,
        warmupSets: r.warmup_sets ?? 0,
        notes: '',
        kg: null,
        superset: r.superset_group,
        muscle: meta.get(key)?.primaryMuscle ?? '',
        last: best ? { kg: best.kg, reps: best.reps } : null,
      }];
    }),
  };
}

/** What this coach sent lately, newest first; one replaced before it was opened never reached them. */
export async function sentSuggestions(db: SupabaseClient, linkId: string): Promise<SentSuggestion[]> {
  const rows = must(
    await db.from('coach_suggestions').select('id, title, total, taken, status, seen_at, created_at').eq('link', linkId).neq('status', 'replaced').order('created_at', { ascending: false }).limit(SENT_SHOWN),
  ) as { id: string; title: string; total: number; taken: number; status: SentSuggestion['status']; seen_at: string | null; created_at: string }[];
  return rows.map((r) => ({ id: r.id, title: r.title, total: r.total, taken: r.taken, status: r.status, seen: r.seen_at !== null, at: r.created_at }));
}

const asCols = (ref: string): RefCols => ({
  ref_type: ref.startsWith('custom:') ? 'custom' : 'catalog',
  catalog_external_id: ref.startsWith('catalog:') ? ref.slice(8) : null,
  user_exercise_id: ref.startsWith('custom:') ? ref.slice(7) : null,
});

export type SuggestResult = 'sent' | 'closed' | 'limit' | 'gone' | 'invalid' | 'same';

/**
 * The browser says which rows and numbers; names and exercises come from here,
 * so a suggestion can't carry someone else's exercise or a name of its own.
 */
export async function suggestChanges(db: SupabaseClient, coachId: string, userId: string, routineId: string, draft: SuggestionDraft): Promise<SuggestResult> {
  const theirs = { db, userId };
  const refs = [...new Set([...draft.before, ...draft.after].flatMap((r) => (r.ref ? [r.ref] : [])))].map(asCols);
  const customIds = refs.flatMap((r) => r.user_exercise_id ?? []);
  const [template, known, { unit }, meta, mine] = await Promise.all([
    db.from('user_templates').select('name').eq('user_id', userId).eq('id', routineId).is('deleted_at', null).maybeSingle(),
    // Deleted ones too: they may have changed it while the coach was typing.
    db.from('user_template_exercises').select('id, notes').eq('user_id', userId).eq('template_id', routineId),
    profile(theirs),
    metaFor(theirs, refs),
    customRows({ db, userId: coachId }, customIds),
  ]);
  if (template.error) throw new Error('routines');
  if (!template.data) return 'gone';
  const notes = new Map((must(known) as { id: string; notes: string | null }[]).map((r) => [r.id, r.notes ?? '']));
  const own = new Map(mine.map((e) => [refKey(e.ref), e]));
  const before = draft.before.map((r): SuggestedRow => ({ ...r, make: null, kg: null, notes: notes.get(r.id) ?? '', name: meta.get(r.ref ?? '')?.name ?? r.name }));
  if (before.some((r) => !notes.has(r.id) || !r.ref)) return 'invalid';
  const seen = new Map(before.map((r) => [r.id, r]));
  const after: SuggestedRow[] = [];
  for (const r of draft.after) {
    const was = seen.get(r.id);
    if (was) {
      after.push({ ...r, ref: was.ref, make: null, name: was.name, notes: was.notes });
      continue;
    }
    const hit = meta.get(r.ref ?? '');
    const made = own.get(r.ref ?? '');
    if (hit) after.push({ ...r, id: crypto.randomUUID(), make: null, name: hit.name });
    // One the coach made: described, so the phone can add it.
    else if (made) after.push({ ...r, id: crypto.randomUUID(), ref: null, name: made.name, make: { muscle: made.primaryMuscle, equipment: made.equipment, pattern: null, category: null, compound: false } });
    else return 'invalid';
  }
  const suggestion: Suggestion | null = parseSuggestion({ routine: routineId, name: (template.data as { name: string }).name, before, after });
  if (!suggestion) return 'invalid';
  const total = draftLines(suggestion.before, suggestion.after, unit).length;
  if (!total) return 'same';
  const { data, error } = await db.rpc('coach_suggest', {
    p_from: coachId, p_to: userId, p_target: routineId, p_title: suggestion.name, p_reason: draft.reason, p_body: suggestion, p_total: Math.min(total, MAX_TOTAL),
  });
  if (error) throw new Error('suggest');
  return data as SuggestResult;
}
