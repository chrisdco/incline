import { bodyTrend, sanitizeStepsGoal, type BodyTrend } from '@/contracts/plans/arcs';
import { planReport, type PlanReport } from '@/contracts/plans/plan-report';
import { labelledToCanonical } from '@/lib/units';
import { openDatabase } from '../client';
import { exerciseRefFromRow, exerciseRefKey } from '@/sync/exercise-ref';
import { newUuid } from '@/lib/uuid';
import { kvStorage } from '../kv';
import { mutate, type Tx } from '../write';
import { startOfDay, weekdayMon1 } from '../calc';
import { planIsFinished, programWeek } from '@/contracts/plans/next-workout';
import { addDays, planProgress, type PlanProgress } from '@/contracts/plans/plan-progress';
import { fractionalSets, planOverview, planWeekWindow, type PlanOverview } from '@/contracts/plans/plan-overview';
import type { PlanExperience } from '@/contracts/plans/rules';
import { enqueueSync } from '@/sync/outbox';
import { templateRefForId } from '@/sync/template-ref';
import {
  enqueueTemplateExerciseUpsert,
  enqueueTemplateUpsert,
  restoreTemplateSnapshot,
  sanitizeEstimatedMinutes,
  snapshotTemplate,
  softDeleteCustomTemplate,
  writeTemplateState,
  type TemplateSnapshot,
} from './templates';
import { isLight, localDay, localMidnight, NO_ADJUSTMENTS, sanitizeAdjustments, ymdOfDay, type PlanAdjustments } from '@/contracts/plans/plan-shift';
import { BUNDLED_PLAN_GOALS, isBodyGoal, isPlanGoal, keyLiftProgress, sanitizeKeyLifts, type BodyGoal, type KeyLift, type KeyLiftProgress, type LiftPoint, type PlanGoal } from '@/contracts/plans/plan-goal';
import { WORKING_PR_PREDICATE } from './coaching/prs';
import type { MuscleGroup, Program, ProgramWorkout } from '../types';
import {
  type ProgramRow,
  type ProgramWorkoutRow,
} from './helpers';

export { weekdayMon1 };

export const ACTIVE_PROGRAM_KEY = 'active_program';

export interface ActiveProgramState {
  programId: number;
  /** Local midnight ms of the plan's first day: activation, or a later day the person chose. */
  startedAt: number;
  /** What the person decided about shifting (plan-shift): skips, "not today", keep dates. */
  adjustments?: PlanAdjustments;
}

export interface TodayProgramSlot {
  program: Program;
  /** Session key for skip / not today; null on a rest day. */
  sessionKey: string | null;
  /** Local midnight of the day this session was planned for, when it moved here. */
  movedFrom: number | null;
  /** Local midnight of the start day while the plan hasn't started; else null. */
  startsOn: number | null;
  /** Paused weeks in a row before this one (2+ offers pick up / restart). */
  away: number;
  week: number;
  day: number;
  workout: ProgramWorkout | null;
  /** Primary muscles covered by today's template (if any). */
  muscles: MuscleGroup[];
  /** Today's session was marked lighter: half the working sets (plan-adapt). */
  light: boolean;
  /** True when this calendar day has no programmed session. */
  isRestDay: boolean;
  /** Today had a session and it's done (isRestDay is then true too: nothing is left). */
  doneToday: boolean;
  /** The plan's last week is over: it schedules nothing until run again. */
  finished: boolean;
  /** Sessions still to do from today on, soonest first (local midnight each), after shifting. */
  upcoming: { at: number; templateId: number | null; name: string }[];
}

const PROGRAM_TABLES = ['programs', 'program_workouts'] as const;

async function enqueueProgramUpsert(tx: Tx, programId: number): Promise<void> {
  const p = await tx.getFirstAsync<ProgramRow>(
    'SELECT * FROM programs WHERE id = ? AND is_custom = 1',
    programId,
  );
  if (!p?.uuid) return;
  await enqueueSync('user_programs', p.uuid, p.deleted_at ? 'delete' : 'upsert', {
    name: p.name,
    description: p.description,
    weeks: p.weeks,
    goal: p.goal,
    body_goal: p.body_goal,
    key_lifts: sanitizeKeyLifts(p.key_lifts),
    steps_goal: sanitizeStepsGoal(p.steps_goal),
    created_at: p.created_at,
    updated_at: p.updated_at,
    deleted_at: p.deleted_at,
  }, tx);
}

async function enqueueProgramWorkoutUpsert(tx: Tx, slotId: number): Promise<void> {
  const row = await tx.getFirstAsync<
    ProgramWorkoutRow & { program_uuid: string | null; is_custom: number }
  >(
    `SELECT pw.*, p.uuid as program_uuid, p.is_custom as is_custom
     FROM program_workouts pw
     JOIN programs p ON p.id = pw.program_id
     WHERE pw.id = ?`,
    slotId,
  );
  if (!row?.uuid || !row.is_custom || !row.program_uuid) return;
  const templateRef = await templateRefForId(row.template_id);
  if (templateRef.ref === 'unknown') return;
  await enqueueSync('user_program_workouts', row.uuid, row.deleted_at ? 'delete' : 'upsert', {
    program_uuid: row.program_uuid,
    template_ref: templateRef,
    week: row.week,
    day: row.day,
    sort_order: row.sort_order,
    updated_at: row.updated_at ?? Date.now(),
    deleted_at: row.deleted_at,
  }, tx);
}

async function enqueueActiveProgramSync(tx: Tx, state: ActiveProgramState | null): Promise<void> {
  const now = Date.now();
  if (!state) {
    await enqueueSync('user_active_program', 'active', 'delete', {
      updated_at: now,
      deleted_at: now,
    }, tx);
    return;
  }
  const p = await tx.getFirstAsync<ProgramRow>(
    'SELECT * FROM programs WHERE id = ? AND deleted_at IS NULL',
    state.programId,
  );
  if (!p) return;
  await enqueueSync('user_active_program', 'active', 'upsert', {
    custom_program_uuid: p.is_custom ? p.uuid : null,
    seed_program_id: p.is_custom ? null : p.id,
    started_at: state.startedAt,
    starts_on: ymdOfDay(localDay(state.startedAt)),
    adjustments: sanitizeAdjustments(state.adjustments),
    updated_at: now,
    deleted_at: null,
  }, tx);
}

function mapProgram(p: ProgramRow, workouts?: ProgramWorkout[]): Program {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    weeks: p.weeks,
    isCustom: !!p.is_custom,
    goal: isPlanGoal(p.goal) ? p.goal : p.is_custom ? null : BUNDLED_PLAN_GOALS[p.id]?.goal ?? null,
    bodyGoal: isBodyGoal(p.body_goal) ? p.body_goal : null,
    keyLifts: p.is_custom ? sanitizeKeyLifts(p.key_lifts) : BUNDLED_PLAN_GOALS[p.id]?.keyLifts ?? [],
    stepsGoal: sanitizeStepsGoal(p.steps_goal),
    createdAt: p.created_at,
    updatedAt: p.updated_at,
    workouts,
  };
}

export async function listPrograms(): Promise<Program[]> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<ProgramRow>(
    'SELECT * FROM programs WHERE deleted_at IS NULL ORDER BY is_custom DESC, name',
  );
  const slots = await db.getAllAsync<ProgramWorkoutRow>(
    'SELECT * FROM program_workouts WHERE deleted_at IS NULL',
  );
  const byProgram = new Map<number, ProgramWorkout[]>();
  for (const r of slots) {
    const list = byProgram.get(r.program_id) ?? [];
    list.push({
      id: r.id,
      programId: r.program_id,
      templateId: r.template_id,
      week: r.week,
      day: r.day,
      sortOrder: r.sort_order,
    });
    byProgram.set(r.program_id, list);
  }
  return rows.map((p) => mapProgram(p, byProgram.get(p.id) ?? []));
}

export async function getProgram(id: number): Promise<Program | null> {
  const db = await openDatabase();
  const p = await db.getFirstAsync<ProgramRow>(
    'SELECT * FROM programs WHERE id = ? AND deleted_at IS NULL',
    id,
  );
  if (!p) return null;
  const pwRows = await db.getAllAsync<(ProgramWorkoutRow & { template_name: string | null; estimated_minutes: number | null })>(
    `SELECT pw.*, t.name AS template_name, t.estimated_minutes
     FROM program_workouts pw
     LEFT JOIN workout_templates t ON t.id = pw.template_id AND t.deleted_at IS NULL
     WHERE pw.program_id = ? AND pw.deleted_at IS NULL
     ORDER BY pw.week, pw.day, pw.sort_order`,
    id,
  );
  const workouts: ProgramWorkout[] = pwRows.map((r) => ({
    id: r.id,
    programId: r.program_id,
    templateId: r.template_id,
    week: r.week,
    day: r.day,
    sortOrder: r.sort_order,
    templateName: r.template_name ?? 'Workout',
    estimatedMinutes: r.estimated_minutes ?? 0,
  }));
  return mapProgram(p, workouts);
}

export async function createProgram(name: string, description: string, weeks = 4): Promise<number> {
  const now = Date.now();
  return mutate(PROGRAM_TABLES, async (tx) => {
    const res = await tx.runAsync(
      `INSERT INTO programs (name, description, weeks, is_custom, uuid, created_at, updated_at)
       VALUES (?, ?, ?, 1, ?, ?, ?)`,
      name.trim() || 'My Program',
      description.trim(),
      Math.max(1, Math.min(16, weeks)),
      newUuid(),
      now,
      now,
    );
    const id = res.lastInsertRowId as number;
    await enqueueProgramUpsert(tx, id);
    return id;
  });
}

export async function updateProgram(
  id: number,
  patch: Partial<Pick<Program, 'name' | 'description' | 'weeks' | 'goal' | 'bodyGoal' | 'keyLifts' | 'stepsGoal'>>,
): Promise<void> {
  await mutate(PROGRAM_TABLES, async (tx) => {
    const existing = await tx.getFirstAsync<ProgramRow>(
      'SELECT * FROM programs WHERE id = ? AND is_custom = 1 AND deleted_at IS NULL',
      id,
    );
    if (!existing) return;

    const sets: string[] = [];
    const args: (string | number | null)[] = [];
    if (patch.name !== undefined) { sets.push('name = ?'); args.push(patch.name.trim() || existing.name); }
    if (patch.description !== undefined) { sets.push('description = ?'); args.push(patch.description.trim()); }
    if (patch.weeks !== undefined) {
      const weeks = Math.max(1, Math.min(16, patch.weeks));
      sets.push('weeks = ?');
      args.push(weeks);
    }
    if (patch.goal !== undefined) { sets.push('goal = ?'); args.push(isPlanGoal(patch.goal) ? patch.goal : null); }
    if (patch.bodyGoal !== undefined) { sets.push('body_goal = ?'); args.push(isBodyGoal(patch.bodyGoal) ? patch.bodyGoal : null); }
    if (patch.keyLifts !== undefined) { sets.push('key_lifts = ?'); args.push(JSON.stringify(sanitizeKeyLifts(patch.keyLifts))); }
    if (patch.stepsGoal !== undefined) { sets.push('steps_goal = ?'); args.push(sanitizeStepsGoal(patch.stepsGoal)); }
    if (sets.length === 0) return;
    sets.push('updated_at = ?');
    args.push(Date.now());
    args.push(id);
    await tx.runAsync(`UPDATE programs SET ${sets.join(', ')} WHERE id = ?`, ...args);

    if (patch.weeks !== undefined) {
      const weeks = Math.max(1, Math.min(16, patch.weeks));
      const extra = await tx.getAllAsync<{ id: number }>(
        'SELECT id FROM program_workouts WHERE program_id = ? AND week > ? AND deleted_at IS NULL',
        id,
        weeks,
      );
      const now = Date.now();
      await tx.runAsync(
        'UPDATE program_workouts SET deleted_at = ?, updated_at = ? WHERE program_id = ? AND week > ? AND deleted_at IS NULL',
        now,
        now,
        id,
        weeks,
      );
      for (const slot of extra) {
        await enqueueProgramWorkoutUpsert(tx, slot.id);
      }
    }
    await enqueueProgramUpsert(tx, id);
  });
}

export async function deleteProgram(id: number): Promise<void> {
  const now = Date.now();
  await mutate([...PROGRAM_TABLES, 'kv'], async (tx) => {
    const row = await tx.getFirstAsync<ProgramRow>(
      'SELECT * FROM programs WHERE id = ? AND is_custom = 1',
      id,
    );
    if (!row) return;
    const slots = await tx.getAllAsync<{ id: number }>(
      'SELECT id FROM program_workouts WHERE program_id = ? AND deleted_at IS NULL',
      id,
    );
    await tx.runAsync(
      'UPDATE program_workouts SET deleted_at = ?, updated_at = ? WHERE program_id = ? AND deleted_at IS NULL',
      now, now, id,
    );
    for (const slot of slots) {
      await enqueueProgramWorkoutUpsert(tx, slot.id);
    }
    await tx.runAsync(
      'UPDATE programs SET deleted_at = ?, updated_at = ? WHERE id = ?',
      now, now, id,
    );
    await enqueueProgramUpsert(tx, id);
    const active = parseActiveProgram(await readActiveProgram(tx));
    if (active?.programId === id) await clearActiveProgramIn(tx, true);
  });
}

/** Assign or replace the routine for a week/day slot (custom programs only). */
export async function setProgramDay(
  programId: number,
  week: number,
  day: number,
  templateId: number,
): Promise<void> {
  await mutate(PROGRAM_TABLES, async (tx) => {
    const program = await tx.getFirstAsync<ProgramRow>(
      'SELECT * FROM programs WHERE id = ? AND is_custom = 1 AND deleted_at IS NULL',
      programId,
    );
    if (!program) return;
    const now = Date.now();
    const existing = await tx.getFirstAsync<ProgramWorkoutRow>(
      'SELECT * FROM program_workouts WHERE program_id = ? AND week = ? AND day = ? AND deleted_at IS NULL',
      programId, week, day,
    );
    if (existing) {
      await tx.runAsync(
        'UPDATE program_workouts SET template_id = ?, updated_at = ? WHERE id = ?',
        templateId, now, existing.id,
      );
      await enqueueProgramWorkoutUpsert(tx, existing.id);
    } else {
      const res = await tx.runAsync(
        `INSERT INTO program_workouts (program_id, template_id, week, day, sort_order, uuid, updated_at)
         VALUES (?, ?, ?, ?, 0, ?, ?)`,
        programId, templateId, week, day, newUuid(), now,
      );
      await enqueueProgramWorkoutUpsert(tx, res.lastInsertRowId as number);
    }
    await tx.runAsync('UPDATE programs SET updated_at = ? WHERE id = ?', now, programId);
    await enqueueProgramUpsert(tx, programId);
  });
}

export async function clearProgramDay(programId: number, week: number, day: number): Promise<void> {
  const now = Date.now();
  await mutate(PROGRAM_TABLES, async (tx) => {
    const slots = await tx.getAllAsync<{ id: number }>(
      `SELECT id FROM program_workouts
       WHERE program_id = ? AND week = ? AND day = ? AND deleted_at IS NULL
         AND program_id IN (SELECT id FROM programs WHERE is_custom = 1)`,
      programId, week, day,
    );
    await tx.runAsync(
      `UPDATE program_workouts SET deleted_at = ?, updated_at = ?
       WHERE program_id = ? AND week = ? AND day = ? AND deleted_at IS NULL
         AND program_id IN (SELECT id FROM programs WHERE is_custom = 1)`,
      now, now, programId, week, day,
    );
    for (const slot of slots) {
      await enqueueProgramWorkoutUpsert(tx, slot.id);
    }
    await tx.runAsync('UPDATE programs SET updated_at = ? WHERE id = ? AND is_custom = 1', now, programId);
    await enqueueProgramUpsert(tx, programId);
  });
}

/** Copy week 1 slots onto weeks 2..N (custom programs). */
export async function applyWeek1ToAllWeeks(programId: number): Promise<void> {
  const program = await getProgram(programId);
  if (!program?.isCustom) return;
  const week1 = (program.workouts ?? []).filter((w) => w.week === 1);
  const now = Date.now();
  await mutate(PROGRAM_TABLES, async (tx) => {
    const oldSlots = await tx.getAllAsync<{ id: number }>(
      'SELECT id FROM program_workouts WHERE program_id = ? AND week > 1 AND deleted_at IS NULL',
      programId,
    );
    await tx.runAsync(
      'UPDATE program_workouts SET deleted_at = ?, updated_at = ? WHERE program_id = ? AND week > 1 AND deleted_at IS NULL',
      now, now, programId,
    );
    for (const slot of oldSlots) {
      await enqueueProgramWorkoutUpsert(tx, slot.id);
    }
    for (let week = 2; week <= program.weeks; week++) {
      for (const slot of week1) {
        const res = await tx.runAsync(
          `INSERT INTO program_workouts (program_id, template_id, week, day, sort_order, uuid, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          programId, slot.templateId, week, slot.day, slot.sortOrder, newUuid(), now,
        );
        await enqueueProgramWorkoutUpsert(tx, res.lastInsertRowId as number);
      }
    }
    await tx.runAsync('UPDATE programs SET updated_at = ? WHERE id = ?', now, programId);
    await enqueueProgramUpsert(tx, programId);
  });
}

function parseActiveProgram(raw: string | null): ActiveProgramState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as ActiveProgramState;
    if (!parsed?.programId || !parsed?.startedAt) return null;
    return { programId: parsed.programId, startedAt: parsed.startedAt, adjustments: sanitizeAdjustments(parsed.adjustments) };
  } catch {
    return null;
  }
}

async function readActiveProgram(tx: Tx): Promise<string | null> {
  const row = await tx.getFirstAsync<{ value: string }>('SELECT value FROM kv WHERE key = ?', ACTIVE_PROGRAM_KEY);
  return row?.value ?? null;
}

// The active program lives in kv; written on the mutate() tx (not kvStorage)
// so the kv change and its outbox row commit together.
async function clearActiveProgramIn(tx: Tx, sync: boolean): Promise<void> {
  await tx.runAsync('DELETE FROM kv WHERE key = ?', ACTIVE_PROGRAM_KEY);
  if (sync) await enqueueActiveProgramSync(tx, null);
}

export async function getActiveProgramState(): Promise<ActiveProgramState | null> {
  return parseActiveProgram(await kvStorage.getItem(ACTIVE_PROGRAM_KEY));
}

async function writeActiveProgram(tx: Tx, state: ActiveProgramState): Promise<void> {
  await tx.runAsync(
    'INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    ACTIVE_PROGRAM_KEY,
    JSON.stringify({ ...state, updatedAt: Date.now() }),
  );
  await enqueueActiveProgramSync(tx, state);
}

/**
 * Make a plan active. `startsOn` (local midnight) lets a person start on a
 * later day, e.g. next Monday; weeks run from that day. Returns the previous
 * state so the caller can offer Undo (restoreActiveProgram).
 */
export async function setActiveProgram(programId: number, startsOn?: number): Promise<ActiveProgramState | null> {
  const state: ActiveProgramState = {
    programId,
    startedAt: startOfDay(startsOn ?? Date.now()),
    adjustments: NO_ADJUSTMENTS,
  };
  let previous: ActiveProgramState | null = null;
  await mutate(['kv'], async (tx) => {
    previous = parseActiveProgram(await readActiveProgram(tx));
    await writeActiveProgram(tx, state);
  });
  return previous;
}

/** Undo for setActiveProgram / restart: put the previous active plan back exactly. */
export async function restoreActiveProgram(previous: ActiveProgramState | null): Promise<void> {
  await mutate(['kv'], async (tx) => {
    if (previous) await writeActiveProgram(tx, previous);
    else await clearActiveProgramIn(tx, true);
  });
}

/**
 * Change the active plan's adjustments (skip, not today, keep dates) in one
 * transaction with its sync row. Returns the previous value for Undo.
 */
export async function updatePlanAdjustments(change: (a: PlanAdjustments) => PlanAdjustments): Promise<PlanAdjustments | null> {
  let previous: PlanAdjustments | null = null;
  await mutate(['kv'], async (tx) => {
    const active = parseActiveProgram(await readActiveProgram(tx));
    if (!active) return;
    previous = active.adjustments ?? NO_ADJUSTMENTS;
    await writeActiveProgram(tx, { ...active, adjustments: sanitizeAdjustments(change(previous)) });
  });
  return previous;
}

export async function clearActiveProgram(opts?: { sync?: boolean }): Promise<void> {
  await mutate(['kv'], (tx) => clearActiveProgramIn(tx, opts?.sync !== false));
}

interface ActiveCalendarInputs {
  active: ActiveProgramState;
  program: Program;
  start: number;
  logs: { started_at: number; name: string; template_id: number | null }[];
  /** Primary muscles per plan routine, for the 48 h rule when shifting. */
  musclesOf: (templateId: string | number) => MuscleGroup[] | undefined;
}

/**
 * Everything the shifting calendar needs (plan-shift), in two batched
 * queries: finished workouts since the start, and the plan routines' primary
 * muscles. Shared by Today, progress and the overview so they agree.
 */
async function activeCalendarInputs(): Promise<ActiveCalendarInputs | null> {
  const active = await getActiveProgramState();
  if (!active) return null;
  const program = await getProgram(active.programId);
  if (!program || program.weeks < 1) return null;
  const start = startOfDay(active.startedAt);
  const db = await openDatabase();
  const templateIds = [...new Set((program.workouts ?? []).map((w) => w.templateId).filter((t): t is number => !!t))];
  const [logs, muscleRows] = await Promise.all([
    db.getAllAsync<{ started_at: number; name: string; template_id: number | null }>(
      `SELECT started_at, name, template_id FROM workout_logs
       WHERE deleted_at IS NULL AND ended_at IS NOT NULL AND started_at >= ?`,
      start,
    ),
    templateIds.length
      ? db.getAllAsync<{ template_id: number; primary_muscle: string }>(
          `SELECT DISTINCT te.template_id, e.primary_muscle
           FROM template_exercises te
           JOIN exercises e ON e.id = te.exercise_id
           WHERE te.deleted_at IS NULL AND e.deleted_at IS NULL AND te.template_id IN (${inList(templateIds.length)})`,
          ...templateIds,
        )
      : Promise.resolve([]),
  ]);
  const byTemplate = new Map<number, MuscleGroup[]>();
  for (const r of muscleRows) byTemplate.set(r.template_id, [...(byTemplate.get(r.template_id) ?? []), r.primary_muscle as MuscleGroup]);
  return { active, program, start, logs, musclesOf: (id) => byTemplate.get(Number(id)) };
}

function progressFrom(inputs: ActiveCalendarInputs, now: number) {
  const { program, start, logs, active, musclesOf } = inputs;
  return planProgress<number>({
    startedAt: start,
    weeks: program.weeks,
    schedule: (program.workouts ?? []).map((w) => ({ week: w.week, day: w.day, routineId: w.templateId ?? null, name: w.templateName ?? null })),
    workouts: logs.map((l) => ({ startedAt: l.started_at, routineId: l.template_id, name: l.name })),
    now,
    adjust: active.adjustments,
    muscles: musclesOf,
  });
}

/**
 * Today's session in the active plan, after shifting (plan-shift): a missed
 * session moves to the next open day, a missed week pauses the plan, and a
 * plan can start on a later day.
 */
export async function getTodayProgramSlot(now = Date.now()): Promise<TodayProgramSlot | null> {
  const active = await getActiveProgramState();
  if (!active) return null;
  const check = await getProgram(active.programId);
  if (!check || check.weeks < 1) {
    await clearActiveProgram();
    return null;
  }
  const inputs = await activeCalendarInputs();
  if (!inputs) return null;
  const { program } = inputs;
  const progress = progressFrom(inputs, now);
  const today = localDay(now);
  const day = weekdayMon1(now);
  const upcoming = progress.calendar.sessions
    .filter((x) => (x.status === 'today' || x.status === 'upcoming') && x.date !== null && x.date >= today)
    .sort((a, b) => a.date! - b.date!)
    .slice(0, 8)
    .map((x) => ({ at: localMidnight(x.date!), templateId: x.routineIds[0] ?? null, name: x.name ?? 'Workout' }));
  const base = { program, week: progress.week, day, away: progress.away, sessionKey: null, movedFrom: null, startsOn: null, light: false, doneToday: false, upcoming };
  if (!progress.started) {
    return { ...base, workout: null, muscles: [], isRestDay: false, finished: false, startsOn: progress.startsOn };
  }
  if (progress.finished) {
    return { ...base, workout: null, muscles: [], isRestDay: false, finished: true };
  }
  const s = progress.calendar.sessions.find((x) => x.date === today && x.status === 'today') ?? null;
  const templateId = s?.routineIds[0] ?? null;
  const workout = templateId !== null ? (program.workouts ?? []).find((w) => w.templateId === templateId && w.week === s!.week) ?? null : null;
  return {
    ...base,
    workout,
    muscles: templateId !== null ? inputs.musclesOf(templateId) ?? [] : [],
    isRestDay: !s,
    doneToday: !s && progress.calendar.sessions.some((x) => x.date === today && x.status === 'done'),
    finished: false,
    sessionKey: s?.key ?? null,
    light: isLight(active.adjustments, s?.key),
    movedFrom: s?.movedFrom != null ? localMidnight(s.movedFrom) : null,
  };
}

export interface ActivePlanProgress extends PlanProgress {
  programId: number;
  programName: string;
  startedAt: number;
}

/** Progress through the active program after shifting. Two batched queries. */
export async function getActivePlanProgress(now = Date.now()): Promise<ActivePlanProgress | null> {
  const inputs = await activeCalendarInputs();
  if (!inputs) return null;
  const { calendar: _calendar, ...progress } = progressFrom(inputs, now);
  return { ...progress, programId: inputs.program.id, programName: inputs.program.name, startedAt: inputs.start };
}

export interface ActivePlanOverview extends PlanOverview {
  programId: number;
  programName: string;
  startedAt: number;
  goal: PlanGoal | null;
  bodyGoal: BodyGoal | null;
  /** Key lifts with on-track status; exerciseId is the local id (null if not on this device). */
  keyLifts: (KeyLiftProgress & { exerciseId: number | null })[];
  /** Bodyweight trend over the plan, when it has a body goal. */
  bodyTrend: BodyTrend | null;
  stepsGoal: number | null;
  /** What the person decided (plan-shift), incl. lighter sessions and dismissed suggestions. */
  adjustments: PlanAdjustments;
}

/**
 * Local exercise ids for stable key-lift keys, in two batched lookups
 * (catalog external ids, custom uuids) plus legacy seed ids.
 */
export async function exerciseIdsForKeys(keys: readonly string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!keys.length) return out;
  const db = await openDatabase();
  const ext = keys.filter((k) => k.startsWith('catalog:')).map((k) => k.slice(8));
  const uuids = keys.filter((k) => k.startsWith('custom:')).map((k) => k.slice(7));
  const [extRows, uuidRows] = await Promise.all([
    ext.length
      ? db.getAllAsync<{ id: number; external_id: string }>(
          `SELECT id, external_id FROM exercises WHERE deleted_at IS NULL AND external_id IN (${inList(ext.length)})`,
          ...ext,
        )
      : Promise.resolve([]),
    uuids.length
      ? db.getAllAsync<{ id: number; uuid: string }>(
          `SELECT id, uuid FROM exercises WHERE deleted_at IS NULL AND is_custom = 1 AND uuid IN (${inList(uuids.length)})`,
          ...uuids,
        )
      : Promise.resolve([]),
  ]);
  for (const r of extRows) out.set(`catalog:${r.external_id}`, r.id);
  for (const r of uuidRows) out.set(`custom:${r.uuid}`, r.id);
  // Legacy seed rows not yet backfilled with an external id (see resolveExerciseRef).
  const seeds = ext.filter((e) => e.startsWith('seed:') && !out.has(`catalog:${e}`)).map((e) => Number(e.slice(5))).filter(Number.isInteger);
  if (seeds.length) {
    const rows = await db.getAllAsync<{ id: number }>(
      `SELECT id FROM exercises WHERE is_custom = 0 AND source = 'seed' AND external_id IS NULL AND deleted_at IS NULL AND id IN (${inList(seeds.length)})`,
      ...seeds,
    );
    for (const r of rows) out.set(`catalog:seed:${r.id}`, r.id);
  }
  return out;
}

/** Key-lift progress over a plan window: one batched set query for all lifts. */
async function keyLiftsFor(lifts: readonly KeyLift[], start: number, end: number, now: number): Promise<ActivePlanOverview['keyLifts']> {
  if (!lifts.length) return [];
  const ids = await exerciseIdsForKeys(lifts.map((l) => l.key));
  const local = [...new Set(ids.values())];
  const db = await openDatabase();
  const rows = local.length
    ? await db.getAllAsync<{ exercise_id: number; at: number; weight: number; reps: number }>(
        // The workout's day, not the typing's: imports and late edits keep their date.
        `SELECT s.exercise_id, w.started_at AS at, s.weight, s.reps
         FROM set_entries s JOIN workout_logs w ON w.id = s.workout_log_id
         WHERE s.exercise_id IN (${inList(local.length)}) AND ${WORKING_PR_PREDICATE}`,
        ...local,
      )
    : [];
  const byId = new Map<number, LiftPoint[]>();
  for (const r of rows) {
    const list = byId.get(r.exercise_id) ?? [];
    list.push({ at: r.at, weightKg: r.weight, reps: r.reps });
    byId.set(r.exercise_id, list);
  }
  return lifts.map((l) => {
    const id = ids.get(l.key) ?? null;
    return { ...keyLiftProgress(l, id ? byId.get(id) ?? [] : [], start, end, now), exerciseId: id };
  });
}

const inList = (n: number) => Array.from({ length: n }, () => '?').join(', ');

/**
 * Whether starting `templateId` now is today's plan session marked lighter
 * (plan-adapt): same exercises, half the working sets.
 */
export async function isLightPlanStart(templateId: number, now = Date.now()): Promise<boolean> {
  const [slot, active] = await Promise.all([getTodayProgramSlot(now), getActiveProgramState()]);
  if (!slot?.sessionKey || slot.workout?.templateId !== templateId) return false;
  return isLight(active?.adjustments, slot.sessionKey);
}

/**
 * The active plan's overview (PLANS.md §3, §5): phases, this week, adherence
 * and sets per muscle vs the target band. A fixed number of batched queries,
 * never one per row.
 */
export async function getActivePlanOverview(now = Date.now()): Promise<ActivePlanOverview | null> {
  const inputs = await activeCalendarInputs();
  if (!inputs) return null;
  const { program, start, logs, active } = inputs;
  const db = await openDatabase();
  const slots = program.workouts ?? [];
  // Pauses move the weeks, so the current plan week comes from the calendar.
  const win = planWeekWindow(progressFrom(inputs, now));

  const [profile, doneRows] = await Promise.all([
    db.getFirstAsync<{ experience_level: string | null }>('SELECT experience_level FROM user_profile WHERE id = 1'),
    db.getAllAsync<{ exercise_id: number; n: number }>(
      `SELECT s.exercise_id, COUNT(*) AS n FROM set_entries s
       JOIN workout_logs w ON w.id = s.workout_log_id
       WHERE w.ended_at IS NOT NULL AND w.deleted_at IS NULL AND s.deleted_at IS NULL AND s.completed = 1
         AND s.set_type = 'working' AND s.reps > 0 AND w.started_at >= ? AND w.started_at < ?
       GROUP BY s.exercise_id`,
      win.from,
      win.to,
    ),
  ]);

  // This week's routines, counted once per scheduled slot.
  const weekTemplates = slots.filter((s) => s.week === win.week && s.templateId).map((s) => s.templateId);
  const uniqueTemplates = [...new Set(weekTemplates)];
  const plannedRows = uniqueTemplates.length
    ? await db.getAllAsync<{ template_id: number; exercise_id: number; target_sets: number }>(
        `SELECT template_id, exercise_id, target_sets FROM template_exercises
         WHERE deleted_at IS NULL AND template_id IN (${inList(uniqueTemplates.length)})`,
        ...uniqueTemplates,
      )
    : [];

  const exerciseIds = [...new Set([...doneRows.map((r) => r.exercise_id), ...plannedRows.map((r) => r.exercise_id)])];
  const primary = new Map<number, string>();
  const secondary = new Map<number, string[]>();
  if (exerciseIds.length) {
    const [prim, sec] = await Promise.all([
      db.getAllAsync<{ id: number; primary_muscle: string }>(
        `SELECT id, primary_muscle FROM exercises WHERE id IN (${inList(exerciseIds.length)})`,
        ...exerciseIds,
      ),
      db.getAllAsync<{ exercise_id: number; muscle: string }>(
        `SELECT exercise_id, muscle FROM exercise_secondary_muscles WHERE exercise_id IN (${inList(exerciseIds.length)})`,
        ...exerciseIds,
      ),
    ]);
    for (const r of prim) primary.set(r.id, r.primary_muscle);
    for (const r of sec) secondary.set(r.exercise_id, [...(secondary.get(r.exercise_id) ?? []), r.muscle]);
  }
  const muscleRow = (exerciseId: number, sets: number) => ({
    sets,
    primary: primary.get(exerciseId) ?? null,
    secondary: secondary.get(exerciseId) ?? [],
  });
  const timesThisWeek = new Map<number, number>();
  for (const t of weekTemplates) timesThisWeek.set(t, (timesThisWeek.get(t) ?? 0) + 1);

  const level = profile?.experience_level;
  const experience: PlanExperience = level === 'beginner' || level === 'advanced' ? level : 'intermediate';
  const overview = planOverview({
    weeks: program.weeks,
    startedAt: start,
    slots: slots.map((s) => ({ week: s.week, day: s.day, name: s.templateName ?? null, routineId: s.templateId ?? null })),
    workouts: logs.map((l) => ({ startedAt: l.started_at, name: l.name, routineId: l.template_id })),
    now,
    experience,
    adjust: active.adjustments,
    muscles: inputs.musclesOf,
    doneSets: fractionalSets(doneRows.map((r) => muscleRow(r.exercise_id, r.n))),
    plannedSets: weekTemplates.length
      ? fractionalSets(plannedRows.map((r) => muscleRow(r.exercise_id, r.target_sets * (timesThisWeek.get(r.template_id) ?? 1))))
      : null,
  });
  const [keyLifts, weighIns] = await Promise.all([
    keyLiftsFor(program.keyLifts, start, overview.endsOn, now),
    program.bodyGoal
      ? db.getAllAsync<{ weight: number; unit: string; recorded_at: number }>(
          'SELECT weight, unit, recorded_at FROM bodyweight_entries WHERE deleted_at IS NULL AND recorded_at >= ? ORDER BY recorded_at',
          start - 14 * 86_400_000,
        )
      : Promise.resolve([]),
  ]);
  const bodyTrendNow = program.bodyGoal
    ? bodyTrend(program.bodyGoal, weighIns.map((w) => ({ at: w.recorded_at, kg: labelledToCanonical(w.weight, w.unit) })), start, now)
    : null;
  return {
    ...overview,
    programId: program.id,
    programName: program.name,
    startedAt: start,
    goal: program.goal,
    bodyGoal: program.bodyGoal,
    keyLifts,
    bodyTrend: bodyTrendNow,
    stepsGoal: program.stepsGoal,
    adjustments: active.adjustments ?? NO_ADJUSTMENTS,
  };
}

/**
 * The active plan's report (PLANS.md §8, contracts/plans/plan-report): the
 * overview plus every working set of the exercises trained in the plan (any
 * date, for the record baseline) and the bodyweight in the window. Three
 * batched queries on top of the overview.
 */
export async function getActivePlanReport(now = Date.now()): Promise<PlanReport | null> {
  const overview = await getActivePlanOverview(now);
  if (!overview) return null;
  const db = await openDatabase();
  const start = overview.progress.startsOn;
  const [rows, weighIns, profile] = await Promise.all([
    db.getAllAsync<{ exercise_id: number; name: string; primary_muscle: string | null; at: number; weight: number; reps: number }>(
      `SELECT s.exercise_id, e.name, e.primary_muscle, w.started_at AS at, s.weight, s.reps
       FROM set_entries s
       JOIN workout_logs w ON w.id = s.workout_log_id
       JOIN exercises e ON e.id = s.exercise_id
       WHERE s.completed = 1 AND s.deleted_at IS NULL AND s.reps > 0
         AND (s.set_type IS NULL OR s.set_type = 'working')
         AND w.ended_at IS NOT NULL AND w.deleted_at IS NULL
         AND s.exercise_id IN (
           SELECT DISTINCT s2.exercise_id FROM set_entries s2
           JOIN workout_logs w2 ON w2.id = s2.workout_log_id
           WHERE w2.started_at >= ? AND w2.deleted_at IS NULL AND s2.deleted_at IS NULL
         )`,
      start,
    ),
    db.getAllAsync<{ weight: number; unit: string; recorded_at: number }>(
      'SELECT weight, unit, recorded_at FROM bodyweight_entries WHERE deleted_at IS NULL AND recorded_at >= ? AND recorded_at <= ?',
      start,
      now,
    ),
    db.getFirstAsync<{ experience_level: string | null; unit: string | null }>('SELECT experience_level, unit FROM user_profile WHERE id = 1'),
  ]);
  const ids = [...new Set(rows.map((r) => r.exercise_id))];
  const secondary = new Map<number, string[]>();
  if (ids.length) {
    const sec = await db.getAllAsync<{ exercise_id: number; muscle: string }>(
      `SELECT exercise_id, muscle FROM exercise_secondary_muscles WHERE exercise_id IN (${inList(ids.length)})`,
      ...ids,
    );
    for (const r of sec) secondary.set(r.exercise_id, [...(secondary.get(r.exercise_id) ?? []), r.muscle]);
  }
  const level = profile?.experience_level;
  return planReport({
    progress: overview.progress,
    phases: overview.phases,
    experience: level === 'beginner' || level === 'advanced' ? level : 'intermediate',
    lifts: overview.keyLifts,
    sets: rows.map((r) => ({
      key: String(r.exercise_id),
      name: r.name,
      at: r.at,
      weightKg: r.weight,
      reps: r.reps,
      primary: r.primary_muscle,
      secondary: secondary.get(r.exercise_id) ?? [],
    })),
    bodyweight: weighIns.map((w) => ({ at: w.recorded_at, kg: labelledToCanonical(w.weight, w.unit) })),
    unit: profile?.unit === 'imperial' ? 'imperial' : 'metric',
    now,
  });
}

/** One routine of an AI-built plan; rows are already resolved to catalog ids. */
export interface PlanTemplateInput {
  name: string;
  estimatedMinutes: number;
  rows: { exerciseId: number; sets: number; repsMin: number; repsMax: number; restSeconds: number; notes: string }[];
}

export interface PlanInsertInput {
  name: string;
  description: string;
  weeks: number;
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  goal?: PlanGoal | null;
  bodyGoal?: BodyGoal | null;
  keyLifts?: KeyLift[];
  /** Local exercise ids to become key lifts (resolved to stable keys here). */
  keyLiftExerciseIds?: number[];
  stepsGoal?: number | null;
  templates: PlanTemplateInput[];
  /** `template` indexes `templates`; `day` is the weekday, 1 = Monday. */
  schedule: { week: number; day: number; template: number }[];
}

export const PLAN_TABLES = ['workout_templates', 'template_exercises', ...PROGRAM_TABLES, 'kv'] as const;

/**
 * Writes a whole plan (its routines, the program and every week's slots) in
 * the caller's transaction. Slots are enqueued here with the new routines'
 * uuids: templateRefForId reads outside `tx` and would not see them yet.
 */
export async function insertPlan(tx: Tx, plan: PlanInsertInput): Promise<{ programId: number; templateIds: number[] }> {
  const now = Date.now();
  const templates: { id: number; uuid: string }[] = [];
  for (const t of plan.templates) {
    const uuid = newUuid();
    const res = await tx.runAsync(
      `INSERT INTO workout_templates (name, description, category, difficulty, estimated_minutes, is_custom, uuid, created_at, updated_at)
       VALUES (?, ?, 'strength', ?, ?, 1, ?, ?, ?)`,
      t.name, `Part of ${plan.name}`, plan.difficulty, sanitizeEstimatedMinutes(t.estimatedMinutes), uuid, now, now,
    );
    const id = res.lastInsertRowId;
    templates.push({ id, uuid });
    await enqueueTemplateUpsert(tx, id);
    for (const [i, row] of t.rows.entries()) {
      const child = await tx.runAsync(
        `INSERT INTO template_exercises (template_id, exercise_id, sort_order, target_sets, target_reps_min, target_reps_max, rest_seconds, notes, uuid, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id, row.exerciseId, i, row.sets, row.repsMin, row.repsMax, row.restSeconds, row.notes, newUuid(), now,
      );
      await enqueueTemplateExerciseUpsert(tx, child.lastInsertRowId);
    }
  }
  const programUuid = newUuid();
  const keyLifts = [...(plan.keyLifts ?? [])];
  for (const id of plan.keyLiftExerciseIds ?? []) {
    const row = await tx.getFirstAsync<{ name: string; is_custom: number; uuid: string | null; external_id: string | null }>(
      'SELECT name, is_custom, uuid, external_id FROM exercises WHERE id = ?',
      id,
    );
    const key = row ? exerciseRefKey(exerciseRefFromRow(id, row)) : null;
    if (row && key) keyLifts.push({ key, name: row.name });
  }
  const res = await tx.runAsync(
    `INSERT INTO programs (name, description, weeks, is_custom, goal, body_goal, key_lifts, steps_goal, uuid, created_at, updated_at)
     VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?)`,
    plan.name, plan.description, Math.max(1, Math.min(16, plan.weeks)),
    isPlanGoal(plan.goal) ? plan.goal : null, isBodyGoal(plan.bodyGoal) ? plan.bodyGoal : null,
    JSON.stringify(sanitizeKeyLifts(keyLifts)), sanitizeStepsGoal(plan.stepsGoal), programUuid, now, now,
  );
  const programId = res.lastInsertRowId;
  await enqueueProgramUpsert(tx, programId);
  for (const slot of plan.schedule) {
    const t = templates[slot.template];
    if (!t || slot.week < 1 || slot.week > plan.weeks) continue;
    const uuid = newUuid();
    await tx.runAsync(
      `INSERT INTO program_workouts (program_id, template_id, week, day, sort_order, uuid, updated_at)
       VALUES (?, ?, ?, ?, 0, ?, ?)`,
      programId, t.id, slot.week, slot.day, uuid, now,
    );
    await enqueueSync('user_program_workouts', uuid, 'upsert', {
      program_uuid: programUuid,
      template_ref: { ref: 'custom', templateUuid: t.uuid },
      week: slot.week,
      day: slot.day,
      sort_order: 0,
      updated_at: now,
      deleted_at: null,
    }, tx);
  }
  return { programId, templateIds: templates.map((t) => t.id) };
}

/** Undo for insertPlan: soft-deletes the program, its slots and its routines in `tx`. */
export async function softDeletePlan(tx: Tx, programId: number, templateIds: number[]): Promise<void> {
  const now = Date.now();
  const slots = await tx.getAllAsync<{ id: number; uuid: string | null }>(
    'SELECT id, uuid FROM program_workouts WHERE program_id = ? AND deleted_at IS NULL',
    programId,
  );
  await tx.runAsync(
    'UPDATE program_workouts SET deleted_at = ?, updated_at = ? WHERE program_id = ? AND deleted_at IS NULL',
    now, now, programId,
  );
  for (const s of slots) {
    if (s.uuid) await enqueueSync('user_program_workouts', s.uuid, 'delete', { updated_at: now, deleted_at: now }, tx);
  }
  await tx.runAsync('UPDATE programs SET deleted_at = ?, updated_at = ? WHERE id = ? AND is_custom = 1', now, now, programId);
  await enqueueProgramUpsert(tx, programId);
  const active = parseActiveProgram(await readActiveProgram(tx));
  if (active?.programId === programId) await clearActiveProgramIn(tx, true);
  for (const id of templateIds) await softDeleteCustomTemplate(tx, id);
}

/** One exercise row of a plan routine (plan edits). */
export interface PlanRoutineRow {
  templateId: number;
  exerciseId: number;
  name: string;
}

/** Exercise rows of the given routines, in order. One query. */
export async function getPlanRoutineRows(templateIds: number[]): Promise<PlanRoutineRow[]> {
  const ids = [...new Set(templateIds)];
  if (ids.length === 0) return [];
  const db = await openDatabase();
  const rows = await db.getAllAsync<{ template_id: number; exercise_id: number; name: string | null }>(
    `SELECT te.template_id, te.exercise_id, e.name
     FROM template_exercises te
     LEFT JOIN exercises e ON e.id = te.exercise_id
     WHERE te.template_id IN (${ids.map(() => '?').join(',')}) AND te.deleted_at IS NULL
     ORDER BY te.template_id, te.sort_order`,
    ...ids,
  );
  return rows.map((r) => ({ templateId: r.template_id, exerciseId: r.exercise_id, name: r.name ?? 'Exercise' }));
}

/** The approved target of an AI plan edit, resolved to ids. */
export interface PlanEditPayload {
  programId: number;
  name: string;
  weeks: number;
  slots: { week: number; day: number; templateId: number }[];
  swaps: { templateId: number; fromExerciseId: number; toExerciseId: number }[];
  summary: string;
}

export interface PlanEditBefore {
  programId: number;
  name: string;
  weeks: number;
  templates: { templateId: number; snapshot: TemplateSnapshot }[];
}

export interface PlanEditAfter {
  insertedSlots: number[];
  removedSlots: number[];
}

/**
 * Moves a custom program to `payload` in the caller's transaction: name and
 * weeks, slots by diff (unchanged slots keep their ids), and exercise swaps
 * inside its routines. Returns what a revert needs.
 */
export async function writePlanEdit(
  tx: Tx,
  payload: PlanEditPayload,
): Promise<{ before: PlanEditBefore; after: PlanEditAfter }> {
  const program = await tx.getFirstAsync<ProgramRow>(
    'SELECT * FROM programs WHERE id = ? AND is_custom = 1 AND deleted_at IS NULL',
    payload.programId,
  );
  if (!program) throw new Error('program not found');
  const now = Date.now();
  const live = await tx.getAllAsync<{ id: number; week: number; day: number; template_id: number }>(
    'SELECT id, week, day, template_id FROM program_workouts WHERE program_id = ? AND deleted_at IS NULL',
    payload.programId,
  );
  const key = (s: { week: number; day: number; templateId: number }) => `${s.week}:${s.day}:${s.templateId}`;
  const target = new Set(payload.slots.map(key));
  const kept = new Set<string>();
  const removedSlots: number[] = [];
  for (const s of live) {
    const k = key({ week: s.week, day: s.day, templateId: s.template_id });
    if (target.has(k) && !kept.has(k)) {
      kept.add(k);
      continue;
    }
    await tx.runAsync('UPDATE program_workouts SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, s.id);
    await enqueueProgramWorkoutUpsert(tx, s.id);
    removedSlots.push(s.id);
  }
  const insertedSlots: number[] = [];
  for (const s of payload.slots) {
    if (kept.has(key(s))) continue;
    kept.add(key(s));
    const res = await tx.runAsync(
      `INSERT INTO program_workouts (program_id, template_id, week, day, sort_order, uuid, updated_at)
       VALUES (?, ?, ?, ?, 0, ?, ?)`,
      payload.programId, s.templateId, s.week, s.day, newUuid(), now,
    );
    insertedSlots.push(res.lastInsertRowId);
    await enqueueProgramWorkoutUpsert(tx, res.lastInsertRowId);
  }

  const templates: PlanEditBefore['templates'] = [];
  const byTemplate = new Map<number, Map<number, number>>();
  for (const s of payload.swaps) {
    const map = byTemplate.get(s.templateId) ?? new Map<number, number>();
    map.set(s.fromExerciseId, s.toExerciseId);
    byTemplate.set(s.templateId, map);
  }
  for (const [templateId, map] of byTemplate) {
    const snapshot = await snapshotTemplate(tx, templateId);
    if (!snapshot) continue;
    const rows = snapshot.rows.map((r) => ({
      id: r.id,
      exerciseId: map.get(r.exercise_id) ?? r.exercise_id,
      sets: r.target_sets,
      repsMin: r.target_reps_min,
      repsMax: r.target_reps_max,
    }));
    await writeTemplateState(tx, templateId, snapshot.name, rows, snapshot.rows);
    templates.push({ templateId, snapshot });
  }

  await tx.runAsync(
    'UPDATE programs SET name = ?, weeks = ?, updated_at = ? WHERE id = ?',
    payload.name, Math.max(1, Math.min(16, payload.weeks)), now, payload.programId,
  );
  await enqueueProgramUpsert(tx, payload.programId);
  return {
    before: { programId: payload.programId, name: program.name, weeks: program.weeks, templates },
    after: { insertedSlots, removedSlots },
  };
}

/** Undo for writePlanEdit. */
export async function restorePlanEdit(tx: Tx, before: PlanEditBefore, after: PlanEditAfter): Promise<void> {
  const now = Date.now();
  for (const id of after.insertedSlots) {
    await tx.runAsync(
      'UPDATE program_workouts SET deleted_at = ?, updated_at = ? WHERE id = ? AND program_id = ?',
      now, now, id, before.programId,
    );
    await enqueueProgramWorkoutUpsert(tx, id);
  }
  for (const id of after.removedSlots) {
    await tx.runAsync(
      'UPDATE program_workouts SET deleted_at = NULL, updated_at = ? WHERE id = ? AND program_id = ?',
      now, id, before.programId,
    );
    await enqueueProgramWorkoutUpsert(tx, id);
  }
  for (const t of before.templates) await restoreTemplateSnapshot(tx, t.templateId, t.snapshot, []);
  await tx.runAsync(
    'UPDATE programs SET name = ?, weeks = ?, updated_at = ? WHERE id = ? AND is_custom = 1',
    before.name, before.weeks, now, before.programId,
  );
  await enqueueProgramUpsert(tx, before.programId);
}
