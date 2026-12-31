import { isDumbbellExercise, resolveDumbbellLoad, sanitizeDumbbellLoads } from '../_shared/contracts/coaching/dumbbell-load.ts';
import { asRepQuality, effectiveRpe } from '../_shared/contracts/coaching/rep-quality.ts';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { recordActivity, takeSnapshot, type RecordInput } from './activity.ts';
import type { MemoryFact } from '../_shared/contracts/ai/chat.ts';
import { asMemoryKind, shapeMemory } from '../_shared/contracts/ai/memory.ts';

import { helpMissWords, shapeHelp } from '../_shared/contracts/help/help.ts';
import { recordHelpMisses } from '../_shared/edge/help-miss.ts';
import { SEED_EXERCISES } from '../_shared/contracts/catalog/seed-exercises.ts';
import { rankSearch } from '../_shared/contracts/search/exercise-search.ts';
import {
  argDays,
  argLimit,
  argText,
  candidateExternalId,
  catalogEquipment,
  catalogMuscle,
  estimateRoutineMinutes,
  matchExercise,
  parseCreateRoutine,
  parseEditProgram,
  parseEditRoutine,
  rankExercises,
  refKey,
  seedIdFromExternal,
  toUnit,
  unitLabel,
  type ExerciseCandidate,
  type ExerciseRef,
  type Unit,
} from '../_shared/contracts/mcp/tools.ts';
import {
  buildProposal,
  clampWeeks,
  liftHistories,
  matchLift,
  normalizeRefKey,
  parseProgressionProposal,
  progressionFindings,
  shapeChangelog,
  shapeProgressionReview,
  shapeProposalResult,
  shapeExerciseHistory,
  shapePersonalRecords,
  shapeTrainingSummary,
  shapeWorkoutDetail,
  shapeWorkoutList,
  shapeProfileIdentity,
  trainingStreakWeeks,
  isWorkingSet,
  type NormSet,
} from '../_shared/contracts/mcp/shape.ts';
import { shapeCoachTraining, type CoachTraining } from '../_shared/contracts/people/coach.ts';
import { dayNumberOf, pickNextWorkout, shapeNextWorkout } from '../_shared/contracts/plans/next-workout.ts';
import { shapeProgramList } from '../_shared/contracts/plans/program-list.ts';
import { bodyTrend, sanitizeStepsGoal, type BodyTrend } from '../_shared/contracts/plans/arcs.ts';
import type { BodyGoal } from '../_shared/contracts/plans/plan-goal.ts';
import { isBodyGoal, isPlanGoal, keyLiftProgress, normalizeLiftKey, sanitizeKeyLifts, type KeyLift, type KeyLiftProgress, type LiftPoint } from '../_shared/contracts/plans/plan-goal.ts';
import { fractionalSets, planOverview, planWeekWindow, type PlanOverview } from '../_shared/contracts/plans/plan-overview.ts';
import { planProgress } from '../_shared/contracts/plans/plan-progress.ts';
import { planReport, shapePlanReport } from '../_shared/contracts/plans/plan-report.ts';
import { planSuggestions, shapeSuggestions, stallContext } from '../_shared/contracts/plans/plan-adapt.ts';
import { nextPlanOffer, shapeNextPlanOffer } from '../_shared/contracts/plans/crowds.ts';
import { sanitizeAdjustments, startDayOfRow, type PlanAdjustments } from '../_shared/contracts/plans/plan-shift.ts';
import {
  diffProgramSlots,
  parseProgramForm,
  planProgramEdit,
  type NamedStoredSlot,
  type StoredProgramSlot,
} from '../_shared/contracts/plans/program-form.ts';
import { diffRoutineRows, parseRoutineForm, type RoutineExerciseRef, type RoutineFormRow, type StoredRoutineRow } from '../_shared/contracts/templates/routine-form.ts';
import { planRoutineEdit, type NamedStoredRow } from '../_shared/contracts/templates/routine-edit.ts';
import {
  parseRemedyPlan,
  PROGRESSION_RULE_VERSION,
  type ProgressionDecision,
} from '../_shared/contracts/coaching/progression.ts';

/**
 * Tool handlers. Every query is scoped to the token's user and skips
 * soft-deleted rows; lookups are batched (`in (...)`), never per row.
 * Loads are stored in kg and reported in the user's unit.
 */
export type ToolResult = { ok: true; data: unknown } | { ok: false; error: string };
type Args = Record<string, unknown>;

export interface Ctx {
  db: SupabaseClient;
  userId: string;
  /** Token label slug, for `mcp:<client>` attribution. */
  client?: string;
  /** Who to show in Settings → Connected AI ("Claude Code"); set for MCP calls. */
  label?: string;
  tokenId?: string | null;
}

/** Log a recorded write (Settings → Connected AI lists it and can undo it). */
function record(ctx: Ctx, a: Omit<RecordInput, 'userId' | 'tokenId' | 'client'>): Promise<void> {
  return recordActivity(ctx.db, { ...a, userId: ctx.userId, tokenId: ctx.tokenId ?? null, client: ctx.label ?? ctx.client ?? 'AI app' });
}

const SET_SCAN = 5000;

// ---------- exercise metadata ----------

const SEED: ExerciseCandidate[] = SEED_EXERCISES.map(([id, name, primaryMuscle, secondaryMuscles, equipment, aliases]) => ({
  ref: { refType: 'catalog', externalId: `seed:${id}` },
  name,
  aliases,
  primaryMuscle,
  secondaryMuscles,
  equipment,
}));
const SEED_BY_ID = new Map(SEED_EXERCISES.map(([id], i) => [id, SEED[i]!]));

let catalog: { rows: ExerciseCandidate[]; byId: Map<string, ExerciseCandidate>; at: number } | null = null;
const CATALOG_TTL_MS = 30 * 60_000;

/** The shared catalog (~1.3k rows, name + muscles only), cached per isolate. */
async function catalogRows(db: SupabaseClient): Promise<ExerciseCandidate[]> {
  if (catalog && Date.now() - catalog.at < CATALOG_TTL_MS) return catalog.rows;
  const rows: ExerciseCandidate[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from('exercises')
      .select('external_id, name, target_muscle, secondary_muscles, equipment, category')
      .order('name')
      .range(from, from + 999);
    if (error || !data) break;
    for (const e of data) {
      rows.push({
        ref: { refType: 'catalog', externalId: e.external_id },
        name: e.name,
        aliases: [],
        primaryMuscle: catalogMuscle(e.target_muscle),
        secondaryMuscles: (e.secondary_muscles ?? []).map(catalogMuscle),
        equipment: catalogEquipment(e.equipment),
        kind: e.category ?? undefined,
      });
    }
    if (data.length < 1000) break;
  }
  catalog = { rows, byId: new Map(rows.map((r) => [(r.ref as { externalId: string }).externalId, r])), at: Date.now() };
  return rows;
}

export async function customRows(ctx: Ctx, ids?: string[]): Promise<ExerciseCandidate[]> {
  let q = ctx.db
    .from('user_exercises')
    .select('id, name, primary_muscle, secondary_muscles, equipment, aliases')
    .eq('user_id', ctx.userId)
    .is('deleted_at', null);
  if (ids) {
    if (ids.length === 0) return [];
    q = q.in('id', ids);
  }
  const { data } = await q.limit(1000);
  return (data ?? []).map((e) => ({
    ref: { refType: 'custom', userExerciseId: e.id },
    name: e.name,
    aliases: e.aliases ?? [],
    primaryMuscle: e.primary_muscle,
    secondaryMuscles: e.secondary_muscles ?? [],
    equipment: e.equipment,
  }));
}

export interface RefCols {
  ref_type: string;
  catalog_external_id: string | null;
  user_exercise_id: string | null;
}

export function rowRef(r: RefCols): ExerciseRef | null {
  if (r.ref_type === 'custom') return r.user_exercise_id ? { refType: 'custom', userExerciseId: r.user_exercise_id } : null;
  if (!r.catalog_external_id) return null;
  const seed = seedIdFromExternal(r.catalog_external_id);
  return { refType: 'catalog', externalId: seed !== null ? `seed:${seed}` : r.catalog_external_id };
}

/** Metadata for every ref in `rows`, in one batch per source. */
export async function metaFor(ctx: Ctx, rows: RefCols[]): Promise<Map<string, ExerciseCandidate>> {
  const out = new Map<string, ExerciseCandidate>();
  const customIds = new Set<string>();
  let needCatalog = false;
  for (const r of rows) {
    const ref = rowRef(r);
    if (!ref) continue;
    if (ref.refType === 'custom') customIds.add(ref.userExerciseId);
    else {
      const seed = seedIdFromExternal(ref.externalId);
      if (seed !== null) {
        const hit = SEED_BY_ID.get(seed);
        if (hit) out.set(refKey(ref), hit);
      } else needCatalog = true;
    }
  }
  if (needCatalog) {
    await catalogRows(ctx.db);
    for (const r of rows) {
      const ref = rowRef(r);
      if (ref?.refType === 'catalog' && !out.has(refKey(ref))) {
        const hit = catalog!.byId.get(ref.externalId);
        if (hit) out.set(refKey(ref), hit);
      }
    }
  }
  for (const c of await customRows(ctx, [...customIds])) out.set(refKey(c.ref), c);
  return out;
}

function nameOf(meta: Map<string, ExerciseCandidate>, r: RefCols): string {
  const ref = rowRef(r);
  return (ref && meta.get(refKey(ref))?.name) ?? 'Unknown exercise';
}

// ---------- profile ----------

export async function profile(ctx: Ctx): Promise<{ unit: Unit; row: Record<string, unknown> | null }> {
  const { data } = await ctx.db
    .from('profiles')
    .select('name, goal, experience_level, unit, bodyweight, handle, bio, account_visibility, visibility')
    .eq('user_id', ctx.userId)
    .is('deleted_at', null)
    .maybeSingle();
  return { unit: data?.unit === 'imperial' ? 'imperial' : 'metric', row: data };
}

async function getProfile(ctx: Ctx): Promise<ToolResult> {
  const { unit, row } = await profile(ctx);
  const { data: bw } = await ctx.db
    .from('bodyweight_entries')
    .select('weight, unit, recorded_at')
    .eq('user_id', ctx.userId)
    .is('deleted_at', null)
    .order('recorded_at', { ascending: false })
    .limit(1);
  const latest = bw?.[0];
  const bwKg = latest ? (latest.unit === 'lb' ? latest.weight * 0.45359237 : latest.weight) : (row?.bodyweight as number | null) ?? null;
  return {
    ok: true,
    data: {
      name: row?.name || null,
      goal: row?.goal ?? null,
      experience_level: row?.experience_level ?? null,
      unit: unitLabel(unit),
      bodyweight: bwKg ? toUnit(bwKg, unit) : null,
      bodyweight_recorded_at: latest?.recorded_at ?? null,
      ...shapeProfileIdentity(row ?? null),
    },
  };
}

// ---------- routines ----------

async function listRoutines(ctx: Ctx, args: Args): Promise<ToolResult> {
  const { data: tpl } = await ctx.db
    .from('user_templates')
    .select('id, name, description, estimated_minutes, updated_at')
    .eq('user_id', ctx.userId)
    .is('deleted_at', null)
    .order('updated_at', { ascending: false })
    .limit(argLimit(args, 30));
  const ids = (tpl ?? []).map((t) => t.id);
  const counts = new Map<string, number>();
  if (ids.length) {
    const { data: rows } = await ctx.db
      .from('user_template_exercises')
      .select('template_id')
      .eq('user_id', ctx.userId)
      .is('deleted_at', null)
      .in('template_id', ids);
    for (const r of rows ?? []) counts.set(r.template_id, (counts.get(r.template_id) ?? 0) + 1);
  }
  return {
    ok: true,
    data: {
      routines: (tpl ?? []).map((t) => ({
        id: t.id,
        name: t.name,
        description: t.description || undefined,
        exercises: counts.get(t.id) ?? 0,
        estimated_minutes: t.estimated_minutes,
      })),
      note: 'Only the user\'s own routines; built-in templates are not listed.',
    },
  };
}

async function getRoutine(ctx: Ctx, args: Args): Promise<ToolResult> {
  const id = argText(args, 'routine_id', 64);
  if (!id) return { ok: false, error: 'routine_id is required' };
  const { data: tpl } = await ctx.db
    .from('user_templates')
    .select('id, name, description, estimated_minutes')
    .eq('user_id', ctx.userId)
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle();
  if (!tpl) return { ok: false, error: 'routine not found' };
  const { data: rows } = await ctx.db
    .from('user_template_exercises')
    .select('ref_type, catalog_external_id, user_exercise_id, sort_order, target_sets, target_reps_min, target_reps_max, rest_seconds, notes, warmup_sets')
    .eq('user_id', ctx.userId)
    .eq('template_id', id)
    .is('deleted_at', null)
    .order('sort_order');
  const meta = await metaFor(ctx, rows ?? []);
  return {
    ok: true,
    data: {
      ...tpl,
      exercises: (rows ?? []).map((r) => ({
        exercise: nameOf(meta, r),
        // Warm-ups come before the working sets each time; omitted when none.
        warmup_sets: r.warmup_sets || undefined,
        sets: r.target_sets,
        reps: r.target_reps_min === r.target_reps_max ? `${r.target_reps_min}` : `${r.target_reps_min}-${r.target_reps_max}`,
        rest_seconds: r.rest_seconds,
        notes: r.notes || undefined,
      })),
    },
  };
}

async function createRoutine(ctx: Ctx, args: Args): Promise<ToolResult> {
  const parsed = parseCreateRoutine(args);
  if (!parsed.ok) return parsed;
  const input = parsed.value;
  // Preference on ties: the user's own exercises, then bundled, then catalog.
  const candidates = [...(await customRows(ctx)), ...SEED, ...(await catalogRows(ctx.db))];
  const matched = input.rows.map((r) => ({ row: r, hit: matchExercise(r.exercise, candidates) }));
  const missing = matched.filter((m) => !m.hit);
  if (missing.length) {
    return {
      ok: false,
      error: `No match for: ${missing
        .map((m) => {
          const near = rankExercises(m.row.exercise.split(' ').slice(-1)[0] ?? m.row.exercise, candidates, 3).map((c) => c.name);
          return `"${m.row.exercise}"${near.length ? ` (closest: ${near.join(', ')})` : ''}`;
        })
        .join('; ')}. Use search_exercises and retry with listed names. Nothing was saved.`,
    };
  }

  const now = new Date().toISOString();
  const templateId = crypto.randomUUID();
  const minutes = estimateRoutineMinutes(input.rows);
  const { error: tplError } = await ctx.db.from('user_templates').insert({
    id: templateId,
    user_id: ctx.userId,
    name: input.name,
    description: input.description,
    category: 'strength',
    difficulty: 'intermediate',
    estimated_minutes: minutes,
    created_at: now,
    updated_at: now,
  });
  if (tplError) return { ok: false, error: 'could not save the routine' };
  const { error: rowError } = await ctx.db.from('user_template_exercises').insert(
    matched.map(({ row, hit }, i) => ({
      id: crypto.randomUUID(),
      user_id: ctx.userId,
      template_id: templateId,
      ref_type: hit!.ref.refType,
      catalog_external_id: hit!.ref.refType === 'catalog' ? hit!.ref.externalId : null,
      user_exercise_id: hit!.ref.refType === 'custom' ? hit!.ref.userExerciseId : null,
      sort_order: i,
      target_sets: row.sets,
      target_reps_min: row.repsMin,
      target_reps_max: row.repsMax,
      rest_seconds: row.restSeconds,
      notes: row.notes,
      updated_at: now,
    })),
  );
  if (rowError) {
    // Don't leave an empty routine behind.
    await ctx.db.from('user_templates').update({ deleted_at: now, updated_at: now }).eq('id', templateId);
    return { ok: false, error: 'could not save the routine' };
  }
  await record(ctx, {
    tool: 'create_routine',
    kind: 'routine',
    targetId: templateId,
    targetName: input.name,
    changes: matched.map(({ row, hit }) => `${hit!.name}: ${row.sets}×${row.repsMin === row.repsMax ? row.repsMin : `${row.repsMin}–${row.repsMax}`}`),
    snapshot: null,
    appliedAt: now,
  });
  return {
    ok: true,
    data: {
      routine_id: templateId,
      name: input.name,
      estimated_minutes: minutes,
      exercises: matched.map(({ row, hit }) => ({ requested: row.exercise, saved_as: hit!.name, sets: row.sets, reps: `${row.repsMin}-${row.repsMax}` })),
      note: 'Saved as a new routine. It appears in the Incline app after its next sync (open the app). The user can undo it in Settings → Connected AI.',
    },
  };
}

const PREVIEW_NOTE = 'Nothing saved yet. Show the user these changes and call again with apply: true only after they agree.';
const UNDO_NOTE = 'Saved. The Incline app picks it up on its next sync (open the app). The user can undo it in Incline → Settings → Connected AI.';

/**
 * edit_routine: preview by default, write with apply. Same rows and the same
 * diff as the web editor (routine-form.ts), so unchanged rows aren't touched
 * and the phone pulls the rest on its next sync.
 */
async function editRoutine(ctx: Ctx, args: Args): Promise<ToolResult> {
  const parsed = parseEditRoutine(args);
  if (!parsed.ok) return parsed;
  const input = parsed.value;
  const [tplRes, rowsRes] = await Promise.all([
    ctx.db.from('user_templates').select('id, name, description').eq('user_id', ctx.userId).eq('id', input.routineId).is('deleted_at', null).maybeSingle(),
    ctx.db
      .from('user_template_exercises')
      .select('id, ref_type, catalog_external_id, user_exercise_id, sort_order, target_sets, target_reps_min, target_reps_max, rest_seconds, warmup_sets, notes, superset_group')
      .eq('user_id', ctx.userId)
      .eq('template_id', input.routineId)
      .is('deleted_at', null),
  ]);
  if (!tplRes.data) return { ok: false, error: 'routine not found (list_routines has the ids)' };
  if (rowsRes.error) return { ok: false, error: 'could not load the routine; nothing was saved' };
  const stored = (rowsRes.data ?? []) as StoredRoutineRow[];
  const meta = await metaFor(ctx, stored);
  const named: NamedStoredRow[] = stored.map((r) => ({ ...r, name: nameOf(meta, r) }));
  const name = input.name ?? tplRes.data.name;
  const description = input.description ?? tplRes.data.description ?? '';

  const changes: string[] = [];
  if (name !== tplRes.data.name) changes.push(`Rename to "${name}"`);
  if (description !== (tplRes.data.description ?? '')) changes.push(description ? 'Description updated' : 'Description removed');

  let formRows: RoutineFormRow[] = named.sort((a, b) => a.sort_order - b.sort_order).map((r) => ({
    id: r.id,
    ref: (r.ref_type === 'custom'
      ? { refType: 'custom', userExerciseId: r.user_exercise_id ?? '' }
      : { refType: 'catalog', externalId: r.catalog_external_id ?? '' }) as RoutineExerciseRef,
    sets: r.target_sets,
    repsMin: r.target_reps_min,
    repsMax: r.target_reps_max,
    restSeconds: r.rest_seconds,
    warmupSets: r.warmup_sets ?? 0,
    notes: r.notes ?? '',
    supersetGroup: r.superset_group,
  }));

  if (input.rows) {
    // The routine's own exercises win ties, so "Bench Press" stays the bench it already has.
    const current = [...meta.values()];
    const candidates = [...current, ...(await customRows(ctx)), ...SEED, ...(await catalogRows(ctx.db))];
    const matched = input.rows.map((r) => ({ row: r, hit: matchExercise(r.exercise, candidates) }));
    const missing = matched.filter((m) => !m.hit);
    if (missing.length) {
      return {
        ok: false,
        error: `No match for: ${missing.map((m) => `"${m.row.exercise}"`).join('; ')}. Use search_exercises and retry with listed names. Nothing was saved.`,
      };
    }
    // A stored row may spell a bundled exercise differently than the matcher; reuse its exact ref so it isn't rewritten.
    const storedRef = new Map<string, RoutineExerciseRef>();
    for (const r of formRows) {
      const canon = rowRef({ ref_type: r.ref.refType, catalog_external_id: r.ref.refType === 'catalog' ? r.ref.externalId : null, user_exercise_id: r.ref.refType === 'custom' ? r.ref.userExerciseId : null });
      if (canon) storedRef.set(refKey(canon), r.ref);
    }
    const plan = planRoutineEdit(
      named,
      matched.map(({ row, hit }) => ({
        ref: storedRef.get(refKey(hit!.ref)) ?? (hit!.ref as RoutineExerciseRef),
        name: hit!.name,
        sets: row.sets,
        repsMin: row.repsMin,
        repsMax: row.repsMax,
        restSeconds: row.restSeconds,
        warmupSets: row.warmupSets ?? undefined,
        notes: row.notes ?? undefined,
      })),
    );
    changes.push(...plan.changes);
    formRows = plan.rows;
  }

  if (!changes.length) return { ok: true, data: { routine_id: input.routineId, applied: false, changes: [], note: 'Nothing would change.' } };
  if (!input.apply) return { ok: true, data: { routine_id: input.routineId, applied: false, changes, note: PREVIEW_NOTE } };

  const form = parseRoutineForm({ name, description, rows: formRows });
  if (!form.ok) return form;
  // What this write replaces, so it can be undone from Settings → Connected AI.
  const snapshot = await takeSnapshot(ctx.db, ctx.userId, 'routine', input.routineId);
  if (!snapshot) return { ok: false, error: 'could not load the routine; nothing was saved' };
  const now = new Date().toISOString();
  const { error: tplError } = await ctx.db
    .from('user_templates')
    .update({ name: form.value.name, description: form.value.description, estimated_minutes: estimateRoutineMinutes(form.value.rows), updated_at: now })
    .eq('id', input.routineId)
    .eq('user_id', ctx.userId);
  if (tplError) return { ok: false, error: 'could not save the routine; nothing was saved' };
  // Logged before the rows so even a half-saved edit can be undone.
  await record(ctx, { tool: 'edit_routine', kind: 'routine', targetId: input.routineId, targetName: form.value.name, changes, snapshot, appliedAt: now });
  const { upserts, removedIds } = diffRoutineRows(stored, form.value.rows, () => crypto.randomUUID());
  if (upserts.length) {
    const { error } = await ctx.db
      .from('user_template_exercises')
      .upsert(upserts.map(({ isNew, ...row }) => (void isNew, { ...row, user_id: ctx.userId, template_id: input.routineId, updated_at: now, deleted_at: null })));
    if (error) return { ok: false, error: 'saved the name, but not the exercises; try again' };
  }
  if (removedIds.length) {
    const { error } = await ctx.db.from('user_template_exercises').update({ deleted_at: now, updated_at: now }).in('id', removedIds).eq('user_id', ctx.userId);
    if (error) return { ok: false, error: 'saved, but removed exercises are still there; try again' };
  }
  return { ok: true, data: { routine_id: input.routineId, applied: true, changes, note: UNDO_NOTE } };
}

// ---------- programs ----------

async function listPrograms(ctx: Ctx): Promise<ToolResult> {
  const [progRes] = await Promise.all([
    ctx.db.from('user_programs').select('id, name, description, weeks, goal, body_goal, key_lifts, steps_goal').eq('user_id', ctx.userId).is('deleted_at', null).order('updated_at', { ascending: false }).limit(30),
  ]);
  const programs = (progRes.data ?? []) as { id: string; name: string; description: string | null; weeks: number; goal: string | null; body_goal: string | null; key_lifts: unknown; steps_goal: number | null }[];
  const ids = programs.map((p) => p.id);
  const slots = ids.length
    ? (((
        await ctx.db
          .from('user_program_workouts')
          .select('program_id, ref_type, user_template_id, week, day, sort_order')
          .eq('user_id', ctx.userId)
          .is('deleted_at', null)
          .in('program_id', ids)
      ).data ?? []) as { program_id: string; ref_type: string; user_template_id: string | null; week: number; day: number; sort_order: number }[])
    : [];
  const routineIds = [...new Set(slots.flatMap((s) => (s.user_template_id ? [s.user_template_id] : [])))];
  const names = new Map<string, string>();
  if (routineIds.length) {
    const { data } = await ctx.db.from('user_templates').select('id, name').eq('user_id', ctx.userId).is('deleted_at', null).in('id', routineIds);
    for (const r of (data ?? []) as { id: string; name: string }[]) names.set(r.id, r.name);
  }
  const now = Date.now();
  const plan = await activePlanInputs(ctx).catch(() => null);
  const activeProgram = plan ? programs.find((p) => p.id === plan.programId) : undefined;
  const overview = activeProgram && plan ? await activePlanOverview(ctx, plan, now).catch(() => null) : null;
  const start = plan ? plan.startDay * DAY_MS : 0;
  const end = overview ? overview.endsOn : plan ? start + (plan.weeks * 7 - 1) * DAY_MS : 0;
  const activeLifts = activeProgram && plan
    ? await keyLiftsProgress(ctx, sanitizeKeyLifts(activeProgram.key_lifts), start, end, now).catch(() => null)
    : null;
  const activeBodyGoal = activeProgram && isBodyGoal(activeProgram.body_goal) ? activeProgram.body_goal : null;
  const activeTrend = activeProgram && activeBodyGoal && plan
    ? await bodyTrendFor(ctx, activeBodyGoal, start, now).catch(() => null)
    : null;
  return {
    ok: true,
    data: shapeProgramList(
      programs.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        weeks: p.weeks,
        activeSinceDay: plan?.programId === p.id ? plan.startDay : null,
        slots: slots
          .filter((s) => s.program_id === p.id && (s.ref_type !== 'custom' || (s.user_template_id && names.has(s.user_template_id))))
          .map((s) => ({ week: s.week, day: s.day, sortOrder: s.sort_order, name: s.user_template_id ? names.get(s.user_template_id)! : null })),
        overview: activeProgram?.id === p.id ? overview : null,
        goal: isPlanGoal(p.goal) ? p.goal : null,
        bodyGoal: isBodyGoal(p.body_goal) ? p.body_goal : null,
        keyLifts: activeProgram?.id === p.id && activeLifts ? activeLifts : sanitizeKeyLifts(p.key_lifts),
        stepsGoal: sanitizeStepsGoal(p.steps_goal),
        bodyTrend: activeProgram?.id === p.id ? activeTrend : null,
      })),
      dayNumberOf(new Date(now).toISOString().slice(0, 10)),
    ),
  };
}

/**
 * get_plan_report: the active plan's report (contracts/plans/plan-report),
 * from the same overview, key lifts and recent-sets window as list_programs.
 * Days are UTC like the overview.
 */
async function getPlanReport(ctx: Ctx): Promise<ToolResult> {
  const now = Date.now();
  const plan = await activePlanInputs(ctx).catch(() => null);
  if (!plan) return { ok: true, data: { active: false, report: null, note: 'No active plan. Start one in Incline → Plans to get a report.' } };
  const [overview, progRes, recent, prof, decided] = await Promise.all([
    activePlanOverview(ctx, plan, now),
    ctx.db.from('user_programs').select('key_lifts').eq('user_id', ctx.userId).eq('id', plan.programId).maybeSingle(),
    recentSets(ctx),
    profile(ctx),
    decisions(ctx),
  ]);
  const start = overview.progress.startsOn;
  const [lifts, bw] = await Promise.all([
    keyLiftsProgress(ctx, sanitizeKeyLifts((progRes.data as { key_lifts?: unknown } | null)?.key_lifts), start, overview.endsOn, now),
    ctx.db
      .from('bodyweight_entries')
      .select('weight, unit, recorded_at')
      .eq('user_id', ctx.userId)
      .is('deleted_at', null)
      .gte('recorded_at', new Date(start).toISOString())
      .order('recorded_at')
      .limit(400),
  ]);
  const level = prof.row?.experience_level;
  const report = planReport({
    progress: overview.progress,
    phases: overview.phases,
    experience: level === 'beginner' || level === 'advanced' ? level : 'intermediate',
    lifts,
    sets: normSets(recent.sets, recent.meta)
      .filter(isWorkingSet)
      .map((s) => ({
        key: s.exerciseKey,
        name: s.exercise,
        at: Date.parse(s.startedAt),
        weightKg: s.weightKg,
        reps: s.reps,
        primary: s.primaryMuscle,
        secondary: s.secondaryMuscles,
      })),
    bodyweight: ((bw.data ?? []) as { weight: number; unit: string | null; recorded_at: string }[]).map((r) => ({
      at: Date.parse(r.recorded_at),
      kg: r.unit === 'lb' ? r.weight * 0.45359237 : r.weight,
    })),
    unit: prof.unit,
    now,
  });
  // Suggestions (plan-adapt): stalls from the same review get_progression_review gives; no check-in here.
  const stalls = progressionFindings(normSets(recent.sets, recent.meta), { unit: prof.unit, experience: experienceOf(prof.row), decisions: decided, now })
    .filter((f) => f.status === 'open')
    .map((f) => ({ name: f.name, cause: f.cause }));
  const suggestions = planSuggestions({ overview, adjust: plan.adjustments, stalls, readiness: null });
  return {
    ok: true,
    data: {
      active: true,
      report: shapePlanReport(report),
      next_plan: shapeNextPlanOffer(nextPlanOffer(report)),
      suggestions: shapeSuggestions(suggestions),
      stall_context: overview.started && !overview.finished ? stallContext(overview.phase, overview.week, overview.phases) : null,
    },
  };
}

/** Weigh-in trend since the plan started (contracts/plans/arcs); UTC days. */
async function bodyTrendFor(ctx: Ctx, goal: BodyGoal, start: number, now: number): Promise<BodyTrend> {
  const { data } = await ctx.db
    .from('bodyweight_entries')
    .select('weight, unit, recorded_at')
    .eq('user_id', ctx.userId)
    .is('deleted_at', null)
    .gte('recorded_at', new Date(start - 14 * 86_400_000).toISOString())
    .order('recorded_at')
    .limit(400);
  const rows = (data ?? []) as { weight: number; unit: string | null; recorded_at: string }[];
  return bodyTrend(goal, rows.map((r) => ({ at: Date.parse(r.recorded_at), kg: r.unit === 'lb' ? r.weight * 0.45359237 : r.weight })), start, now);
}

/**
 * Key-lift progress for the active plan (contracts/plans/plan-goal). Uses the
 * recent-sets window (last 150 workouts), the same one get_exercise_history
 * reads; days are UTC like the overview.
 */
async function keyLiftsProgress(ctx: Ctx, lifts: KeyLift[], start: number, end: number, now: number): Promise<KeyLiftProgress[]> {
  if (!lifts.length) return [];
  const { sets, meta } = await recentSets(ctx);
  const byKey = new Map<string, LiftPoint[]>();
  for (const s of normSets(sets, meta)) {
    if (!isWorkingSet(s) || !(s.weightKg > 0)) continue;
    const k = normalizeLiftKey(s.exerciseKey);
    const list = byKey.get(k) ?? [];
    list.push({ at: Date.parse(s.startedAt), weightKg: s.weightKg, reps: s.reps });
    byKey.set(k, list);
  }
  return lifts.map((l) => keyLiftProgress(l, byKey.get(normalizeLiftKey(l.key)) ?? [], start, end, now));
}

const DAY_MS = 86_400_000;

interface PlanInputs {
  programId: string;
  name: string;
  weeks: number;
  /** First day (UTC day number; starts_on when the phone sent it). */
  startDay: number;
  adjustments: PlanAdjustments;
  slots: { week: number; day: number; routineId: string | null; name: string | null }[];
  workouts: { startedAt: number; routineId: string | null; name: string | null }[];
  muscles: Map<string, string[]>;
}

const planInputsCache = new WeakMap<Ctx, Promise<PlanInputs | null>>();

/**
 * Everything the plan calendar needs (contracts/plans/plan-shift) in a fixed
 * number of queries, once per request: the active row, plan, slots, routine
 * names and primary muscles, and finished workouts since the start. The server
 * has no viewer timezone, so days are UTC (starts_on keeps the start exact).
 */
function activePlanInputs(ctx: Ctx): Promise<PlanInputs | null> {
  let hit = planInputsCache.get(ctx);
  if (!hit) {
    hit = loadPlanInputs(ctx);
    planInputsCache.set(ctx, hit);
  }
  return hit;
}

async function loadPlanInputs(ctx: Ctx): Promise<PlanInputs | null> {
  const { data: activeRow } = await ctx.db
    .from('user_active_program')
    .select('custom_program_id, started_at, starts_on, adjustments')
    .eq('user_id', ctx.userId)
    .is('deleted_at', null)
    .maybeSingle();
  const a = activeRow as { custom_program_id: string | null; started_at: string | null; starts_on: string | null; adjustments: unknown } | null;
  if (!a?.custom_program_id) return null;
  const startDay = startDayOfRow(a);
  if (startDay === null) return null;
  const [progRes, slotsRes, logsRes] = await Promise.all([
    ctx.db.from('user_programs').select('name, weeks').eq('id', a.custom_program_id).eq('user_id', ctx.userId).is('deleted_at', null).maybeSingle(),
    ctx.db.from('user_program_workouts').select('week, day, ref_type, user_template_id').eq('program_id', a.custom_program_id).eq('user_id', ctx.userId).is('deleted_at', null),
    ctx.db
      .from('workout_logs')
      .select('started_at, name, template_id')
      .eq('user_id', ctx.userId)
      .is('deleted_at', null)
      .not('ended_at', 'is', null)
      .gte('started_at', new Date(startDay * DAY_MS).toISOString())
      .order('started_at')
      .limit(1000),
  ]);
  const prog = progRes.data as { name: string; weeks: number } | null;
  if (!prog) return null;
  const slotRows = (slotsRes.data ?? []) as { week: number; day: number; ref_type: string; user_template_id: string | null }[];
  const routineIds = [...new Set(slotRows.flatMap((r) => (r.ref_type === 'custom' && r.user_template_id ? [r.user_template_id] : [])))];
  const [namesRes, exRes] = routineIds.length
    ? await Promise.all([
        ctx.db.from('user_templates').select('id, name').eq('user_id', ctx.userId).in('id', routineIds),
        ctx.db.from('user_template_exercises').select('template_id, ref_type, catalog_external_id, user_exercise_id').eq('user_id', ctx.userId).is('deleted_at', null).in('template_id', routineIds),
      ])
    : [{ data: [] }, { data: [] }];
  const names = new Map(((namesRes.data ?? []) as { id: string; name: string }[]).map((r) => [r.id, r.name]));
  const exRows = (exRes.data ?? []) as (RefCols & { template_id: string })[];
  const meta = exRows.length ? await metaFor(ctx, exRows) : new Map<string, ExerciseCandidate>();
  const muscles = new Map<string, string[]>();
  for (const r of exRows) {
    const ref = rowRef(r);
    const m = ref ? meta.get(refKey(ref))?.primaryMuscle : undefined;
    if (!m) continue;
    const list = muscles.get(r.template_id) ?? [];
    if (!list.includes(m)) list.push(m);
    muscles.set(r.template_id, list);
  }
  return {
    programId: a.custom_program_id,
    name: prog.name,
    weeks: prog.weeks,
    startDay,
    adjustments: sanitizeAdjustments(a.adjustments),
    slots: slotRows.map((r) => {
      const id = r.ref_type === 'custom' ? r.user_template_id : null;
      return { week: r.week, day: r.day, routineId: id, name: id ? names.get(id) ?? null : null };
    }),
    workouts: ((logsRes.data ?? []) as { started_at: string; name: string | null; template_id: string | null }[]).map((l) => ({
      startedAt: Date.parse(l.started_at),
      routineId: l.template_id,
      name: l.name,
    })),
    muscles,
  };
}

/**
 * The active plan's overview by the shared contract (PLANS.md): the same
 * phases, week, shifted sessions, adherence and sets-vs-band the app shows.
 * Batched: this week's sets and routines in a fixed number of queries.
 */
async function activePlanOverview(ctx: Ctx, p: PlanInputs, now: number): Promise<PlanOverview> {
  const start = p.startDay * DAY_MS;
  // Pauses move the weeks, so this week comes from the calendar.
  const win = planWeekWindow(
    planProgress<string>({ startedAt: start, weeks: p.weeks, schedule: p.slots, workouts: p.workouts, now, adjust: p.adjustments, muscles: (id) => p.muscles.get(id) }),
  );
  const weeks = p.weeks;
  const weekTemplates = p.slots.filter((s) => s.week === win.week && s.routineId).map((s) => s.routineId!);
  const [prof, recent, plannedRes] = await Promise.all([
    profile(ctx),
    recentSets(ctx, new Date(win.from).toISOString()),
    weekTemplates.length
      ? ctx.db
          .from('user_template_exercises')
          .select('template_id, ref_type, catalog_external_id, user_exercise_id, target_sets')
          .eq('user_id', ctx.userId)
          .is('deleted_at', null)
          .in('template_id', [...new Set(weekTemplates)])
      : Promise.resolve({ data: [] }),
  ]);
  const weekSets = normSets(recent.sets, recent.meta).filter((s) => {
    const t = Date.parse(s.startedAt);
    return t >= win.from && t < win.to && isWorkingSet(s);
  });
  const planned = (plannedRes.data ?? []) as (RefCols & { template_id: string; target_sets: number })[];
  const plannedMeta = planned.length ? await metaFor(ctx, planned) : new Map<string, ExerciseCandidate>();
  const times = new Map<string, number>();
  for (const t of weekTemplates) times.set(t, (times.get(t) ?? 0) + 1);
  const level = prof.row?.experience_level;
  return planOverview({
    weeks,
    startedAt: start,
    slots: p.slots,
    workouts: p.workouts,
    now,
    experience: level === 'beginner' || level === 'advanced' ? level : 'intermediate',
    adjust: p.adjustments,
    muscles: (id) => p.muscles.get(String(id)),
    doneSets: fractionalSets(weekSets.map((s) => ({ sets: 1, primary: s.primaryMuscle, secondary: s.secondaryMuscles }))),
    plannedSets: weekTemplates.length
      ? fractionalSets(
          planned.flatMap((r) => {
            const ref = rowRef(r);
            const m = ref ? plannedMeta.get(refKey(ref)) : undefined;
            return m ? [{ sets: (r.target_sets ?? 0) * (times.get(r.template_id) ?? 1), primary: m.primaryMuscle, secondary: m.secondaryMuscles }] : [];
          }),
        )
      : null,
  });
}

/** edit_program: preview by default, write with apply; the web editor's diff (program-form.ts). */
async function editProgram(ctx: Ctx, args: Args): Promise<ToolResult> {
  const parsed = parseEditProgram(args);
  if (!parsed.ok) return parsed;
  const input = parsed.value;
  const [progRes, slotsRes, routinesRes] = await Promise.all([
    ctx.db.from('user_programs').select('id, name, description, weeks').eq('user_id', ctx.userId).eq('id', input.programId).is('deleted_at', null).maybeSingle(),
    ctx.db
      .from('user_program_workouts')
      .select('id, ref_type, user_template_id, seed_template_id, week, day, sort_order')
      .eq('user_id', ctx.userId)
      .eq('program_id', input.programId)
      .is('deleted_at', null),
    ctx.db.from('user_templates').select('id, name').eq('user_id', ctx.userId).is('deleted_at', null).limit(500),
  ]);
  if (!progRes.data) return { ok: false, error: 'program not found (list_programs has the ids)' };
  if (slotsRes.error || routinesRes.error) return { ok: false, error: 'could not load the program; nothing was saved' };
  const routines = (routinesRes.data ?? []) as { id: string; name: string }[];
  const byId = new Map(routines.map((r) => [r.id, r.name]));
  const byName = new Map(routines.map((r) => [r.name.trim().toLowerCase(), r]));
  const stored = (slotsRes.data ?? []) as StoredProgramSlot[];
  const named: NamedStoredSlot[] = stored.map((s) => ({ ...s, name: (s.user_template_id && byId.get(s.user_template_id)) || 'bundled workout' }));

  let days: { week: number; day: number; routineId: string; name: string }[] | null = null;
  if (input.days) {
    const unknown: string[] = [];
    days = [];
    for (const d of input.days) {
      const hit = byId.has(d.routine) ? { id: d.routine, name: byId.get(d.routine)! } : byName.get(d.routine.trim().toLowerCase());
      if (!hit) unknown.push(`"${d.routine}"`);
      else days.push({ week: d.week, day: d.day, routineId: hit.id, name: hit.name });
    }
    if (unknown.length) return { ok: false, error: `No routine named ${[...new Set(unknown)].join(', ')}. Use list_routines and retry with an id or exact name. Nothing was saved.` };
  }

  const program = progRes.data as { name: string; description: string | null; weeks: number };
  const name = input.name ?? program.name;
  const description = input.description ?? program.description ?? '';
  const weeks = input.weeks ?? program.weeks;
  const changes: string[] = [];
  if (name !== program.name) changes.push(`Rename to "${name}"`);
  if (description !== (program.description ?? '')) changes.push(description ? 'Description updated' : 'Description removed');
  if (weeks !== program.weeks) changes.push(`Length: ${program.weeks} → ${weeks} weeks`);
  const plan = planProgramEdit(named, days, weeks);
  changes.push(...plan.changes);

  if (!changes.length) return { ok: true, data: { program_id: input.programId, applied: false, changes: [], note: 'Nothing would change.' } };
  const form = parseProgramForm({ name, description, weeks, slots: plan.slots });
  if (!form.ok) return form;
  if (!input.apply) return { ok: true, data: { program_id: input.programId, applied: false, changes, note: PREVIEW_NOTE } };

  const snapshot = await takeSnapshot(ctx.db, ctx.userId, 'program', input.programId);
  if (!snapshot) return { ok: false, error: 'could not load the program; nothing was saved' };
  const now = new Date().toISOString();
  const { error: progError } = await ctx.db
    .from('user_programs')
    .update({ name: form.value.name, description: form.value.description, weeks: form.value.weeks, updated_at: now })
    .eq('id', input.programId)
    .eq('user_id', ctx.userId);
  if (progError) return { ok: false, error: 'could not save the program; nothing was saved' };
  await record(ctx, { tool: 'edit_program', kind: 'program', targetId: input.programId, targetName: form.value.name, changes, snapshot, appliedAt: now });
  const { upserts, removedIds } = diffProgramSlots(stored, form.value.slots, () => crypto.randomUUID());
  if (upserts.length) {
    const { error } = await ctx.db
      .from('user_program_workouts')
      .upsert(upserts.map(({ isNew, ...row }) => (void isNew, { ...row, user_id: ctx.userId, program_id: input.programId, updated_at: now, deleted_at: null })));
    if (error) return { ok: false, error: 'saved the name, but not the schedule; try again' };
  }
  if (removedIds.length) {
    const { error } = await ctx.db.from('user_program_workouts').update({ deleted_at: now, updated_at: now }).in('id', removedIds).eq('user_id', ctx.userId);
    if (error) return { ok: false, error: 'saved, but removed workouts are still there; try again' };
  }
  return { ok: true, data: { program_id: input.programId, applied: true, changes, note: UNDO_NOTE } };
}

// ---------- workouts ----------

interface SetRow extends RefCols {
  workout_log_id: string;
  set_index: number;
  weight: number;
  reps: number;
  completed: boolean;
  created_at: string;
  rpe?: number | null;
  rep_quality?: string | null;
  set_type?: string | null;
}

const SET_COLS = 'workout_log_id, ref_type, catalog_external_id, user_exercise_id, set_index, weight, reps, completed, created_at, rpe, rep_quality, set_type';

async function listWorkouts(ctx: Ctx, args: Args): Promise<ToolResult> {
  const { unit } = await profile(ctx);
  let q = ctx.db
    .from('workout_logs')
    .select('id, name, started_at, duration_seconds, total_volume')
    .eq('user_id', ctx.userId)
    .is('deleted_at', null)
    .order('started_at', { ascending: false })
    .limit(argLimit(args, 10));
  const since = argText(args, 'since', 40);
  if (since && !Number.isNaN(Date.parse(since))) q = q.gte('started_at', new Date(since).toISOString());
  const { data: logs } = await q;
  const ids = (logs ?? []).map((l) => l.id);
  const sets = new Map<string, number>();
  if (ids.length) {
    const { data } = await ctx.db
      .from('set_entries')
      .select('workout_log_id')
      .eq('user_id', ctx.userId)
      .eq('completed', true)
      .is('deleted_at', null)
      .in('workout_log_id', ids);
    for (const s of data ?? []) sets.set(s.workout_log_id, (sets.get(s.workout_log_id) ?? 0) + 1);
  }
  return {
    ok: true,
    data: shapeWorkoutList(
      (logs ?? []).map((l) => ({
        id: l.id,
        name: l.name,
        startedAt: l.started_at,
        durationSeconds: l.duration_seconds ?? 0,
        volumeKg: l.total_volume ?? 0,
        completedSets: sets.get(l.id) ?? 0,
      })),
      unit,
    ),
  };
}

async function getWorkout(ctx: Ctx, args: Args): Promise<ToolResult> {
  const id = argText(args, 'workout_id', 64);
  if (!id) return { ok: false, error: 'workout_id is required' };
  const { unit } = await profile(ctx);
  const { data: log } = await ctx.db
    .from('workout_logs')
    .select('id, name, started_at, duration_seconds, total_volume, notes')
    .eq('user_id', ctx.userId)
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle();
  if (!log) return { ok: false, error: 'workout not found' };
  const { data: rows } = await ctx.db
    .from('set_entries')
    .select(SET_COLS)
    .eq('user_id', ctx.userId)
    .eq('workout_log_id', id)
    .is('deleted_at', null)
    .order('created_at')
    .order('set_index');
  const meta = await metaFor(ctx, rows ?? []);
  const sets = ((rows ?? []) as SetRow[]).map((s) => {
    const ref = rowRef(s);
    return {
      exerciseKey: ref ? refKey(ref) : 'unknown',
      exercise: nameOf(meta, s),
      weightKg: s.weight,
      reps: s.reps,
      completed: s.completed,
      setType: (s as { set_type?: string | null }).set_type,
      repQuality: (s as { rep_quality?: string | null }).rep_quality,
    };
  });
  // Prefs only when the workout has a dumbbell exercise (one extra read).
  const hasDumbbell = sets.some((s) => isDumbbellExercise(meta.get(s.exerciseKey)?.equipment));
  const prefs: Record<string, unknown> = hasDumbbell ? await prefsOf(ctx) : {};
  const overrides = sanitizeDumbbellLoads(prefs.exerciseDumbbellLoads);
  return {
    ok: true,
    data: shapeWorkoutDetail(
      {
        id: log.id,
        name: log.name,
        startedAt: log.started_at,
        durationSeconds: log.duration_seconds,
        volumeKg: log.total_volume,
        notes: log.notes,
      },
      sets,
      unit,
      (key) => resolveDumbbellLoad(meta.get(key)?.equipment, overrides, key, prefs.dumbbellLoadDefault),
    ),
  };
}

/** Recent completed sets with their workout dates: one set query + one log query. */
export async function recentSets(ctx: Ctx, sinceIso?: string): Promise<{ sets: (SetRow & { startedAt: string })[]; meta: Map<string, ExerciseCandidate> }> {
  let logsQ = ctx.db
    .from('workout_logs')
    .select('id, started_at')
    .eq('user_id', ctx.userId)
    .is('deleted_at', null)
    .order('started_at', { ascending: false })
    .limit(150);
  if (sinceIso) logsQ = logsQ.gte('started_at', sinceIso);
  const { data: logs } = await logsQ;
  const started = new Map((logs ?? []).map((l) => [l.id, l.started_at as string]));
  if (started.size === 0) return { sets: [], meta: new Map() };
  const { data: rows } = await ctx.db
    .from('set_entries')
    .select(SET_COLS)
    .eq('user_id', ctx.userId)
    .eq('completed', true)
    .is('deleted_at', null)
    .in('workout_log_id', [...started.keys()].slice(0, 150))
    .order('created_at', { ascending: false })
    .limit(SET_SCAN);
  const sets = ((rows ?? []) as SetRow[])
    .filter((s) => started.has(s.workout_log_id))
    .map((s) => ({ ...s, startedAt: started.get(s.workout_log_id)! }));
  return { sets, meta: await metaFor(ctx, sets) };
}

/** Supabase rows → the shared shape input (contracts/mcp/shape.ts). */
function normSets(sets: (SetRow & { startedAt: string })[], meta: Map<string, ExerciseCandidate>): NormSet[] {
  const out: NormSet[] = [];
  for (const s of sets) {
    const ref = rowRef(s);
    if (!ref) continue;
    const key = refKey(ref);
    const m = meta.get(key);
    out.push({
      logId: s.workout_log_id,
      startedAt: s.startedAt,
      exerciseKey: key,
      exercise: m?.name ?? 'Unknown exercise',
      weightKg: s.weight,
      reps: s.reps,
      primaryMuscle: m?.primaryMuscle ?? null,
      secondaryMuscles: m?.secondaryMuscles ?? [],
      rpe: effectiveRpe(s.rpe, asRepQuality(s.rep_quality)),
      dirty: asRepQuality(s.rep_quality) === 'dirty',
      setType: s.set_type ?? null,
    });
  }
  return out;
}

async function exerciseHistory(ctx: Ctx, args: Args): Promise<ToolResult> {
  const query = argText(args, 'exercise', 80);
  if (!query) return { ok: false, error: 'exercise is required' };
  const { unit } = await profile(ctx);
  const { sets, meta } = await recentSets(ctx);
  const logged = [...meta.values()];
  const hit = matchExercise(query, logged);
  if (!hit) {
    return { ok: false, error: `No logged sets match "${query}". Logged exercises include: ${logged.slice(0, 15).map((c) => c.name).join(', ') || 'none'}.` };
  }
  const key = refKey(hit.ref);
  const mine = normSets(sets, meta).filter((s) => s.exerciseKey === key);
  const prefs: Record<string, unknown> = isDumbbellExercise(hit.equipment) ? await prefsOf(ctx) : {};
  const load = resolveDumbbellLoad(
    hit.equipment,
    sanitizeDumbbellLoads(prefs.exerciseDumbbellLoads),
    key,
    prefs.dumbbellLoadDefault,
  );
  return { ok: true, data: shapeExerciseHistory(hit.name, mine, unit, argLimit(args, 10), load) };
}

async function personalRecords(ctx: Ctx, args: Args): Promise<ToolResult> {
  const { unit } = await profile(ctx);
  const { sets, meta } = await recentSets(ctx);
  return { ok: true, data: shapePersonalRecords(normSets(sets, meta), unit, argLimit(args, 20)) };
}

async function trainingSummary(ctx: Ctx, args: Args): Promise<ToolResult> {
  const weeks = clampWeeks(args.weeks);
  const now = Date.now();
  const since = new Date(now - weeks * 7 * 86_400_000).toISOString();
  const [{ sets, meta }, next] = await Promise.all([recentSets(ctx, since), nextWorkout(ctx, now).catch(() => null)]);
  return { ok: true, data: { ...shapeTrainingSummary(normSets(sets, meta), weeks, now), next_workout: next ?? undefined } };
}

/**
 * Today's pick by the shared rule (contracts/plans/next-workout). The server
 * has no viewer timezone, so "today" is the UTC date; custom programs and
 * routines only (bundled ones live in the app).
 */
async function nextWorkout(ctx: Ctx, now: number) {
  const todayYmd = new Date(now).toISOString().slice(0, 10);
  const [plan, logsRes, firstRes] = await Promise.all([
    activePlanInputs(ctx),
    ctx.db
      .from('workout_logs')
      .select('template_id, started_at')
      .eq('user_id', ctx.userId)
      .is('deleted_at', null)
      .not('ended_at', 'is', null)
      .not('template_id', 'is', null)
      .order('started_at', { ascending: false })
      .limit(60),
    ctx.db.from('user_templates').select('id, name').eq('user_id', ctx.userId).is('deleted_at', null).order('name').limit(1),
  ]);
  const logs = (logsRes.data ?? []) as { template_id: string; started_at: string }[];
  const trained = [...new Set(logs.map((l) => l.template_id))];
  const { data: aliveRows } = trained.length
    ? await ctx.db.from('user_templates').select('id, name').eq('user_id', ctx.userId).is('deleted_at', null).in('id', trained)
    : { data: [] };
  const first = (firstRes.data?.[0] as { id: string; name: string } | undefined) ?? null;
  const names = new Map(((aliveRows ?? []) as { id: string; name: string }[]).map((r) => [r.id, r.name]));
  if (first) names.set(first.id, first.name);
  const pick = pickNextWorkout<string>({
    program: plan
      ? {
          name: plan.name,
          weeks: plan.weeks,
          startedDay: plan.startDay,
          slots: plan.slots,
          workouts: plan.workouts.map((w) => ({ day: Math.floor(w.startedAt / DAY_MS), routineId: w.routineId })),
          adjust: plan.adjustments,
          muscles: (id) => plan.muscles.get(id),
        }
      : null,
    today: { day: dayNumberOf(todayYmd), weekdayMon1: new Date(now).getUTCDay() || 7 },
    recent: logs.map((l) => ({ routineId: l.template_id, startedAt: Date.parse(l.started_at) })),
    fallbackRoutineId: first?.id ?? null,
    now,
    alive: (id) => names.has(id),
  });
  let routine = pick.routineId && names.has(pick.routineId) ? { id: pick.routineId, name: names.get(pick.routineId)! } : null;
  if (pick.routineId && !routine) {
    // A program slot's routine you haven't trained yet: one lookup for its name.
    const { data } = await ctx.db.from('user_templates').select('id, name').eq('user_id', ctx.userId).eq('id', pick.routineId).is('deleted_at', null).maybeSingle();
    routine = (data as { id: string; name: string } | null) ?? null;
  }
  return shapeNextWorkout(pick, routine);
}

// ---------- progression (PROGRESSION.md) ----------

type Experience = 'beginner' | 'intermediate' | 'advanced';

interface DecisionRow {
  id: string;
  exercise_ref: string;
  remedy: string;
  params: unknown;
  status: string;
  source: string;
  rationale: string;
  rule_version: string;
  resume_after_sessions: number | null;
  created_at: string;
  resolved_at: string | null;
}

async function decisions(ctx: Ctx): Promise<ProgressionDecision[]> {
  const { data } = await ctx.db
    .from('progression_decisions')
    .select('id, exercise_ref, remedy, params, status, source, rationale, rule_version, resume_after_sessions, created_at, resolved_at')
    .eq('user_id', ctx.userId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(200);
  return ((data ?? []) as DecisionRow[]).map((r) => ({
    id: r.id,
    exerciseKey: normalizeRefKey(r.exercise_ref),
    remedy: r.remedy as ProgressionDecision['remedy'],
    params: parseRemedyPlan(r.params),
    status: r.status as ProgressionDecision['status'],
    source: r.source as ProgressionDecision['source'],
    rationale: r.rationale,
    ruleVersion: r.rule_version,
    resumeAfterSessions: r.resume_after_sessions,
    createdAt: Date.parse(r.created_at),
    resolvedAt: r.resolved_at ? Date.parse(r.resolved_at) : null,
  }));
}

function experienceOf(row: Record<string, unknown> | null): Experience {
  const e = row?.experience_level;
  return e === 'beginner' || e === 'advanced' ? e : 'intermediate';
}

async function prefsOf(ctx: Ctx): Promise<Record<string, unknown>> {
  const { data } = await ctx.db.from('user_preferences').select('payload').eq('user_id', ctx.userId).maybeSingle();
  return (data?.payload as Record<string, unknown> | undefined) ?? {};
}

async function autonomyOf(ctx: Ctx): Promise<string> {
  const v = (await prefsOf(ctx)).progressionAutonomy;
  return typeof v === 'string' ? v : 'ask';
}

async function progressionReview(ctx: Ctx): Promise<ToolResult> {
  const { unit, row } = await profile(ctx);
  const [{ sets, meta }, decided, autonomy] = await Promise.all([recentSets(ctx), decisions(ctx), autonomyOf(ctx)]);
  return {
    ok: true,
    data: shapeProgressionReview(normSets(sets, meta), {
      unit,
      experience: experienceOf(row),
      decisions: decided,
      now: Date.now(),
      autonomy,
    }),
  };
}

/**
 * What a coach sees of someone's training (contracts/people/coach). The
 * `people` function has checked the link; `userId` is the person coached.
 */
export async function coachTraining(db: SupabaseClient, userId: string): Promise<CoachTraining> {
  const ctx: Ctx = { db, userId };
  const now = Date.now();
  // Training only: a synced weigh-in is not theirs to notice.
  const latest = (table: string) => db.from(table).select('synced_at').eq('user_id', userId).order('synced_at', { ascending: false, nullsFirst: false }).limit(1);
  const [{ unit, row }, recent, decided, logs, plan, ...synced] = await Promise.all([
    profile(ctx),
    recentSets(ctx),
    decisions(ctx),
    db.from('workout_logs').select('id, name, started_at, duration_seconds').eq('user_id', userId).is('deleted_at', null).order('started_at', { ascending: false }).limit(50),
    activePlanInputs(ctx),
    latest('workout_logs'),
    latest('user_templates'),
    latest('user_programs'),
  ]);
  if (logs.error || synced.some((s) => s.error)) throw new Error('workouts');
  const overview = plan ? await activePlanOverview(ctx, plan, now) : null;
  const sets = normSets(recent.sets, recent.meta);
  const count = new Map<string, number>();
  for (const s of recent.sets) count.set(s.workout_log_id, (count.get(s.workout_log_id) ?? 0) + 1);
  const workouts = logs.data as { id: string; name: string; started_at: string; duration_seconds: number | null }[];
  return shapeCoachTraining({
    week: workouts.filter((w) => now - Date.parse(w.started_at) < 7 * DAY_MS).length,
    streakWeeks: trainingStreakWeeks(sets, now),
    lastTrained: workouts[0]?.started_at ?? null,
    lastSynced: synced.flatMap((s) => (s.data as { synced_at: string | null }[]).map((r) => r.synced_at)).reduce<string | null>((a, b) => (b && (!a || Date.parse(b) > Date.parse(a)) ? b : a), null),
    plan: plan && overview && {
      name: plan.name,
      week: overview.week,
      weeks: overview.totalWeeks,
      weekDone: overview.adherence.weekDone,
      weekScheduled: overview.adherence.weekScheduled,
      finished: overview.finished,
    },
    stalled: progressionFindings(sets, { unit, experience: experienceOf(row), decisions: decided, now }).map((f) => ({
      exercise: f.name,
      sessions: f.sessions,
      best: `${toUnit(f.best.weightKg, unit)} ${unitLabel(unit)} x ${f.best.reps}`,
      why: f.causeText,
    })),
    workouts: workouts.slice(0, 8).map((w) => ({
      id: w.id,
      name: w.name,
      date: w.started_at,
      minutes: Math.round((w.duration_seconds ?? 0) / 60),
      sets: count.get(w.id) ?? 0,
    })),
  });
}

/** Proposals land in the user's inbox; a runaway client can't flood it. */
const DAILY_PROPOSALS = 20;

async function proposeProgression(ctx: Ctx, args: Args): Promise<ToolResult> {
  const parsed = parseProgressionProposal(args);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  const { data: allowed } = await ctx.db.rpc('ai_task_consume', {
    p_user: ctx.userId,
    p_task: 'mcp:propose',
    p_limit: DAILY_PROPOSALS,
    p_window_seconds: 86_400,
  });
  if (allowed !== true) return { ok: false, error: `That's ${DAILY_PROPOSALS} suggestions today; the user can review them in the app first.` };
  const p = parsed.value;
  const { unit, row } = await profile(ctx);
  const [{ sets, meta }, decided] = await Promise.all([recentSets(ctx), decisions(ctx)]);
  const norm = normSets(sets, meta);
  const lift = matchLift(p.exercise, liftHistories(norm));
  if (!lift) return { ok: false, error: `No recent sets of "${p.exercise}". Use a name from get_progression_review.` };
  const findings = progressionFindings(norm, { unit, experience: experienceOf(row), decisions: decided, now: Date.now() });
  const finding = findings.find((f) => f.exerciseKey === lift.key) ?? null;

  let substitute: { key: string; name: string } | null = null;
  if (p.remedy === 'swap' && p.substitute) {
    const all = [...(await customRows(ctx)), ...SEED, ...(await catalogRows(ctx.db))];
    const hit = matchExercise(p.substitute, all);
    if (hit) substitute = { key: normalizeRefKey(refKey(hit.ref)), name: hit.name };
  }
  const built = buildProposal(p, lift, finding, unit, substitute);
  if (!built.ok) return { ok: false, error: built.error };
  const out = shapeProposalResult(lift, built.plan, built.assessment, unit);
  if (!out.queued) return { ok: true, data: out };

  const now = new Date().toISOString();
  const { error } = await ctx.db.from('progression_decisions').insert({
    id: crypto.randomUUID(),
    user_id: ctx.userId,
    exercise_ref: lift.key,
    exercise_name: lift.name.slice(0, 120),
    remedy: built.plan.remedy,
    params: built.plan,
    status: 'proposed',
    source: `mcp:${ctx.client ?? 'client'}`,
    rationale: p.rationale,
    rule_version: PROGRESSION_RULE_VERSION,
    created_at: now,
    updated_at: now,
  });
  if (error) {
    console.error('propose_progression_change insert failed', error.message);
    return { ok: false, error: 'Could not save the suggestion; try again.' };
  }
  return { ok: true, data: out };
}

async function searchExercises(ctx: Ctx, args: Args): Promise<ToolResult> {
  const query = argText(args, 'query', 80);
  if (!query) return { ok: false, error: 'query is required' };
  const equipment = argText(args, 'equipment', 30)?.toLowerCase();
  let candidates = [...(await customRows(ctx)), ...SEED, ...(await catalogRows(ctx.db))];
  if (equipment) candidates = candidates.filter((c) => c.equipment.toLowerCase() === equipment);
  // Same ranker and vocabulary as the app and web ("abs" finds core work).
  const hits = rankSearch(query, candidates, (c) => ({
    name: c.name,
    aliases: c.aliases,
    muscles: [c.primaryMuscle, ...c.secondaryMuscles],
    equipment: c.equipment,
    kind: c.kind,
    externalId: candidateExternalId(c),
  }))
    .slice(0, argLimit(args, 15))
    .map((r) => r.item);
  return {
    ok: true,
    data: {
      exercises: hits.map((c) => ({
        name: c.name,
        primary_muscle: c.primaryMuscle,
        secondary_muscles: c.secondaryMuscles,
        equipment: c.equipment,
        source: c.ref.refType === 'custom' ? 'custom' : c.ref.externalId.startsWith('seed:') ? 'bundled' : 'catalog',
      })),
    },
  };
}

async function getMemory(ctx: Ctx): Promise<ToolResult> {
  const { data, error } = await ctx.db
    .from('coach_memory')
    .select('id, kind, text, source, status, confidence, created_at, last_used_at, expires_at')
    .eq('user_id', ctx.userId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(120);
  if (error) return { ok: false, error: 'could not read memory' };
  const ms = (v: unknown) => (typeof v === 'string' ? Date.parse(v) : undefined);
  const facts: MemoryFact[] = (data ?? []).map((r: Record<string, unknown>) => ({
    id: String(r.id),
    kind: asMemoryKind(r.kind),
    text: String(r.text ?? ''),
    source: 'user',
    confidence: Number(r.confidence ?? 1),
    status: r.status === 'confirmed' ? 'confirmed' : 'suggested',
    createdAt: ms(r.created_at) ?? 0,
    lastUsedAt: ms(r.last_used_at),
    expiresAt: ms(r.expires_at),
  }));
  return { ok: true, data: shapeMemory(facts, Date.now()) };
}

/** App release notes, not user data: the same contract the app and web read. */
async function getChangelog(_ctx: Ctx, args: Args): Promise<ToolResult> {
  return { ok: true, data: shapeChangelog(argDays(args), Date.now()) };
}

/** App help, not user data: the same entries Ask reads on the phone. */
async function getHelp(ctx: Ctx, args: Args): Promise<ToolResult> {
  const question = argText(args, 'question', 200);
  if (!question) return { ok: false, error: 'question is required' };
  const data = shapeHelp(question);
  // Web Ask's misses are recorded by ai-chat (it sees the result next step); count Claude's here.
  if (!data.answers.length && ctx.client !== 'web-ask') {
    const words = helpMissWords(question);
    if (words) await recordHelpMisses(ctx.db, 'mcp', [words]);
  }
  return { ok: true, data };
}

export const HANDLERS: Record<string, (ctx: Ctx, args: Args) => Promise<ToolResult>> = {
  get_changelog: getChangelog,
  get_help: getHelp,
  get_memory: getMemory,
  get_profile: getProfile,
  list_routines: listRoutines,
  get_routine: getRoutine,
  list_workouts: listWorkouts,
  get_workout: getWorkout,
  get_exercise_history: exerciseHistory,
  get_personal_records: personalRecords,
  get_training_summary: trainingSummary,
  get_progression_review: progressionReview,
  propose_progression_change: proposeProgression,
  search_exercises: searchExercises,
  create_routine: createRoutine,
  list_programs: listPrograms,
  get_plan_report: getPlanReport,
  edit_routine: editRoutine,
  edit_program: editProgram,
};

export const WRITE_TOOLS = new Set(['create_routine', 'edit_routine', 'edit_program', 'propose_progression_change']);
