import { createStore, type StoreApi } from 'zustand/vanilla';

import { captureError } from '@/lib/error-sink';
import {
  applySetToBests,
  bestsFromPrSummary,
  detectSetRecords,
  formatCelebrationKinds,
  isCelebrationPrKind,
  isEligiblePrSet,
} from '@/coaching/pr';
import { describeTargets } from '@/coaching/targets-text';
import { middleReps, targetAt } from '@/contracts/coaching/set-targets';
import { formatWeight } from '@/db/calc';
import { volatileKey } from '@/lib/session-volatile';
import { shouldStartRestAfterComplete } from '@/lib/superset-rest';

import type { ExercisePRSummary, SessionGhost, SessionSet, SessionWorkout, SetPatch } from '@/db/queries';
import type { TrainingSuggestion } from '@/coaching/types';
import type { StepPrefs, StepRule } from '@/contracts/coaching/load-step';
import type { RepQuality } from '@/contracts/coaching/rep-quality';
import {
  countsAsRoutineSet,
  diffSessionAgainstRoutine,
  nextRoutineRows,
  type SessionRoutineDiff,
  type SessionSlot,
} from '@/contracts/templates/session-changes';
import type { AppliedRoutine, RoutineForSession } from '@/db/queries/routine-versions';
import type { SetEntry, SetType, Unit } from '@/db/types';
import { resolveWeightUnit } from '@/lib/units';

/**
 * Live-session engine: every piece of in-progress workout state, outside
 * React, behind one controller. The session screen only reads slices and
 * calls these methods; Track A's lock-screen rest / Live Activity reads the
 * same store. See TECH-DECISIONS §14.
 *
 * SQLite stays the source of truth for rows (writes go through the query
 * module's mutate() calls). The volatile bits that have no column — pause,
 * per-exercise rest, notes draft — persist to the kv table so a kill or
 * relaunch resumes them.
 */

/** Ticking and unticking one set within this is a double tap, not a change of mind. */
const DOUBLE_TAP_MS = 500;

/** Row reads to try while the person keeps editing before showing what we have. */
const READ_TRIES = 5;

/** Re-reads before a just-opened session counts as missing (~0.75 s). */
const OPEN_RETRIES = 3;

export interface UndoEntry {
  id: number;
  kind: 'set' | 'exercise';
  /** Toast title, e.g. "Set removed" / "Bench Press removed". */
  label: string;
  /** Soft-deleted rows to restore, in original order. */
  setIds: number[];
}

export interface SessionEngineState {
  logId: number | null;
  session: SessionWorkout | null;
  loading: boolean;
  lastSets: Record<number, SetEntry[]>;
  prs: Record<number, ExercisePRSummary>;
  suggestions: Record<number, TrainingSuggestion>;
  ghost: SessionGhost | null;
  restSeconds: Record<number, number>;
  /** Exercises whose rest was picked in this workout; the others follow the routine. */
  restPicked: number[];
  /** "Set rest for all": also what exercises added or swapped in later get. */
  restForAll: number | null;
  restKind: 'set' | 'superset';
  /** Epoch ms the clock was paused at; null while running. */
  pausedAt: number | null;
  /** Paused time already banked (excludes the current pause). */
  totalPausedMs: number;
  notesDraft: string;
  /** Exercises set aside for today: collapsed, never a routine change. */
  skipped: number[];
  /** Swapped in here -> the exercise it took the place of. */
  replaced: Record<number, number>;
  /** Newest last. Capped; each entry is undone independently. */
  undo: UndoEntry[];
  finishing: boolean;
  discarding: boolean;
  /** The set just ticked done: the rest bar asks its effort (RPE) there, so rows never move. */
  justDoneSetId: number | null;
}

export { volatileKey };

/** What survives a kill: written to kv under `volatileKey(logId)`. */
export interface VolatileSessionState {
  /**
   * The log's started_at when written. Ids restart after an account wipe, so
   * a payload whose stamp doesn't match the open log belongs to another one.
   */
  startedAt: number;
  pausedAt: number | null;
  totalPausedMs: number;
  restSeconds: Record<number, number>;
  restPicked: number[];
  restForAll: number | null;
  /** The set the last rest belongs to, so Off still ends a rest resumed after a kill. */
  restSetId: number | null;
  notesDraft: string;
  skipped: number[];
  replaced: Record<number, number>;
}

/** What finishing does to the routine when the workout changed its shape. */
export type RoutineChoice = 'update' | 'copy' | 'keep';

/** The finish prompt's input: the routine and how this workout differs from it. */
export interface RoutinePlan {
  routine: RoutineForSession;
  slots: SessionSlot[];
  diff: SessionRoutineDiff;
}

export interface SessionEngineDeps {
  getWorkoutLog: (id: number) => Promise<SessionWorkout | null>;
  getRestDefaultsForSession: (logId: number) => Promise<Record<number, number>>;
  getLastSetsForExercises: (ids: number[]) => Promise<Record<number, SetEntry[]>>;
  getExercisePRSummaries: (ids: number[]) => Promise<Record<number, ExercisePRSummary>>;
  getSessionSuggestions: (
    exerciseIds: number[],
    templateId: number | null,
    unit: Unit,
    unitOverrides?: Readonly<Record<string, Unit>>,
    opts?: { gymUuid?: string | null; now?: number; steps?: StepPrefs },
  ) => Promise<TrainingSuggestion[]>;
  getSessionGhost: (opts: {
    templateId: number | null;
    name: string | null;
    beforeStartedAt: number;
    excludeLogId: number;
  }) => Promise<SessionGhost | null>;
  /** Differs once another finished workout changed; missing = never. */
  getHistoryStamp?: (logId: number) => Promise<string>;
  /** Started as a lighter plan session, with fewer sets than its routine; missing = never. */
  isLightWorkout?: (logId: number) => Promise<boolean>;
  updateSet: (setId: number, patch: SetPatch) => Promise<void>;
  addSet: (logId: number, exerciseId: number) => Promise<number>;
  addWarmUpSet: (logId: number, exerciseId: number) => Promise<number>;
  addDropSet: (afterSetId: number, unit: Unit, steps?: StepRule) => Promise<number>;
  removeSet: (setId: number) => Promise<void>;
  restoreSet: (setId: number) => Promise<void>;
  removeExerciseFromWorkout: (
    logId: number,
    exerciseId: number,
  ) => Promise<{ removed: number; setIds: number[] }>;
  updateWorkoutNotes: (logId: number, notes: string) => Promise<void>;
  /** One transaction: notes, close, outbox rows and the volatile kv entry. */
  finishWorkout: (
    logId: number,
    options?: { pausedMs?: number; notes?: string },
  ) => Promise<{ endedAtLastSet: number | null; restored?: boolean } | void>;
  discardWorkout: (logId: number) => Promise<void>;
  kvGet: (key: string) => Promise<string | null>;
  kvSet: (key: string, value: string) => Promise<void>;
  /** docs/decisions/ROUTINE-CHANGES.md: compare at finish, write back, undo. */
  routines: {
    get: (templateId: number) => Promise<RoutineForSession | null>;
    update: (
      templateId: number,
      next: ReturnType<typeof nextRoutineRows>,
      reason: 'workout-update' | 'workout-rest',
    ) => Promise<AppliedRoutine | null>;
    saveCopy: (
      logId: number,
      sourceId: number,
      next: ReturnType<typeof nextRoutineRows>,
      estimatedMinutes: number,
    ) => Promise<AppliedRoutine | null>;
    restore: (versionId: number) => Promise<boolean>;
  };
  settings: () => {
    unit: Unit;
    /** Per-exercise display units keyed by exerciseRefKey (§15). */
    exerciseWeightUnits: Readonly<Record<string, Unit>>;
    /** What decides how far a weight goes up (contracts/coaching/load-step). */
    steps?: StepPrefs;
    showSessionGhost: boolean;
    autoStartRest: boolean;
    defaultRestSeconds: number;
  };
  now?: () => number;
  /** Notes draft autosave delay; tests pass 0. */
  notesDebounceMs?: number;
  /** Gap between re-reads when a just-opened session isn't there yet; tests pass 0. */
  openRetryMs?: number;
}

/** UI side effects the screen binds while mounted (toast, rest, haptics). */
export interface SessionEngineUi {
  toast: (t: {
    title: string;
    description?: string;
    variant?: 'default' | 'success' | 'warning' | 'destructive' | 'info';
    durationMs?: number | null;
    action?: { label: string; onPress: () => void };
  }) => void;
  startRest: (seconds: number) => void;
  stopRest: () => void;
  celebrate: () => void;
  /** A bar, dumbbell, stack or bell: 0 kg on it means nothing was typed. */
  isLoaded?: (exerciseId: number) => boolean;
}

export const UNDO_LIMIT = 10;

const IDLE: SessionEngineState = {
  logId: null,
  session: null,
  loading: true,
  lastSets: {},
  prs: {},
  suggestions: {},
  ghost: null,
  restSeconds: {},
  restPicked: [],
  restForAll: null,
  restKind: 'set',
  pausedAt: null,
  totalPausedMs: 0,
  notesDraft: '',
  skipped: [],
  replaced: {},
  undo: [],
  finishing: false,
  discarding: false,
  justDoneSetId: null,
};

const NOOP_UI: SessionEngineUi = {
  toast: () => {},
  startRest: () => {},
  stopRest: () => {},
  celebrate: () => {},
};

export type FinishBlock = { reason: 'empty'; message: string } | null;

/** #172: nothing completed means nothing to save. */
export function finishBlock(session: SessionWorkout | null): FinishBlock {
  if (!session || session.sets.some((s) => s.completed)) return null;
  return {
    reason: 'empty',
    message: 'Complete at least one set to save this workout, or discard it instead.',
  };
}

/** Paused ms up to `now`, including a pause still in progress. */
export function pausedMsAt(state: Pick<SessionEngineState, 'pausedAt' | 'totalPausedMs'>, now: number): number {
  return state.totalPausedMs + (state.pausedAt != null ? Math.max(0, now - state.pausedAt) : 0);
}

function parseVolatile(raw: string | null, startedAt: number | undefined): VolatileSessionState | null {
  if (!raw || startedAt == null) return null;
  try {
    const v = JSON.parse(raw) as Partial<VolatileSessionState>;
    if (v.startedAt !== startedAt) return null;
    const ids = (x: unknown) => (Array.isArray(x) ? x.filter((n): n is number => typeof n === 'number') : null);
    return {
      startedAt,
      pausedAt: typeof v.pausedAt === 'number' ? v.pausedAt : null,
      totalPausedMs: typeof v.totalPausedMs === 'number' ? v.totalPausedMs : 0,
      restSeconds: v.restSeconds && typeof v.restSeconds === 'object' ? v.restSeconds : {},
      // Written by an older version: any of them may have been picked.
      restPicked: ids(v.restPicked) ?? Object.keys(v.restSeconds ?? {}).map(Number),
      restForAll: typeof v.restForAll === 'number' ? v.restForAll : null,
      restSetId: typeof v.restSetId === 'number' ? v.restSetId : null,
      notesDraft: typeof v.notesDraft === 'string' ? v.notesDraft : '',
      skipped: ids(v.skipped) ?? [],
      replaced: v.replaced && typeof v.replaced === 'object' ? v.replaced : {},
    };
  } catch {
    return null;
  }
}

/** The workout's exercises in screen order, shaped for the routine diff. */
export function sessionSlots(
  session: SessionWorkout,
  restSeconds: Readonly<Record<number, number>>,
  skipped: readonly number[],
): SessionSlot[] {
  const slots = new Map<number, SessionSlot & { reps: number[] }>();
  for (const set of session.sets) {
    let slot = slots.get(set.exerciseId);
    if (!slot) {
      slot = {
        exerciseId: set.exerciseId,
        name: set.exerciseName,
        workingSets: 0,
        warmupSets: 0,
        usualReps: 0,
        reps: [],
        restSeconds: restSeconds[set.exerciseId] ?? null,
        skipped: skipped.includes(set.exerciseId),
      };
      slots.set(set.exerciseId, slot);
    }
    if (countsAsRoutineSet(set.setType)) {
      slot.workingSets += 1;
      slot.reps.push(set.reps);
    } else if (set.setType === 'warmup') {
      slot.warmupSets = (slot.warmupSets ?? 0) + 1;
    }
  }
  return [...slots.values()].map(({ reps, ...slot }) => ({
    ...slot,
    usualReps: middleReps(reps),
  }));
}

/**
 * A lighter plan session starts with half the routine's sets. Fewer sets than
 * the routine say nothing about it then, and an exercise swapped in stands for
 * the full count of the one it replaced: a halved count never reaches a routine.
 */
export function fullSetCounts(
  slots: readonly SessionSlot[],
  routine: RoutineForSession['slots'],
  replaced: Readonly<Record<number, number>>,
): SessionSlot[] {
  const planned = new Map(routine.map((r) => [r.exerciseId, r.sets]));
  const fullFor = (exerciseId: number): number => {
    const seen = new Set<number>();
    for (let id: number | undefined = exerciseId; id !== undefined && !seen.has(id); id = replaced[id]) {
      const sets = planned.get(id);
      if (sets !== undefined) return sets;
      seen.add(id);
    }
    return 0;
  };
  return slots.map((s) =>
    s.workingSets > 0 ? { ...s, workingSets: Math.max(s.workingSets, fullFor(s.exerciseId)) } : s,
  );
}

const formatTimeOfDay = (ms: number) =>
  new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

function mapSets(
  session: SessionWorkout | null,
  fn: (s: SessionSet) => SessionSet,
  setId: number,
): SessionWorkout | null {
  if (!session) return session;
  return { ...session, sets: session.sets.map((s) => (s.id === setId ? fn(s) : s)) };
}

export function createSessionEngine(deps: SessionEngineDeps) {
  const now = deps.now ?? Date.now;
  const notesDebounceMs = deps.notesDebounceMs ?? 400;
  const store: StoreApi<SessionEngineState> = createStore<SessionEngineState>(() => ({ ...IDLE }));
  let ui: SessionEngineUi = NOOP_UI;
  /** Assist run guard: a newer full assist load drops older responses. */
  let assistRun = 0;
  /** Exercise ids assist has been fetched for (this log). */
  let assistKnown = new Set<number>();
  /** #164: one promise chain per set so writes land in tap order. */
  const setQueues = new Map<number, Promise<void>>();
  let undoSeq = 0;
  let notesTimer: ReturnType<typeof setTimeout> | null = null;
  /** Bumps on every open(); async work for an older open is dropped. */
  let generation = 0;
  /** Bumps on every set edit, so a read can tell it is older than the screen. */
  let writeSeq = 0;
  /**
   * What the person changed while open() is still reading, null once it is
   * done. Until then the screen's pause, rest and notes are blanks, not facts:
   * nothing may save them over what is stored.
   */
  let early: { rest: Record<number, number>; notes?: string } | null = null;
  let opening: Promise<void> = Promise.resolve();
  /** `writeSeq` the rows last read from SQLite stand for. */
  let rowsSeq = 0;
  /** Sets the person typed in or ticked: targets arriving late never replace them. */
  let touched = new Set<number>();
  /** Records before this workout; what is ticked now is added on top (livePrs). */
  let basePrs: Record<number, ExercisePRSummary> = {};
  /** "No reps yet" / "no weight yet" already said, per exercise, in this workout. */
  let askedFor = new Set<string>();
  let lastTick: { setId: number; at: number } | null = null;
  /** The set whose tick started the running rest; unticking it ends that rest. */
  let restSetId: number | null = null;
  /** #142: synchronous guard — a second tap lands before React re-renders. */
  let terminal: Promise<boolean> | null = null;

  const get = store.getState;
  const set = store.setState;
  const isCurrent = (gen: number, logId: number) => gen === generation && get().logId === logId;

  function volatile(): VolatileSessionState {
    const s = get();
    return {
      startedAt: s.session?.startedAt ?? 0,
      pausedAt: s.pausedAt,
      totalPausedMs: s.totalPausedMs,
      restSeconds: s.restSeconds,
      restPicked: s.restPicked,
      restForAll: s.restForAll,
      restSetId,
      notesDraft: s.notesDraft,
      skipped: s.skipped,
      replaced: s.replaced,
    };
  }

  /** Fire-and-forget: kv is the persistence of last resort, never blocks UI. */
  function persistVolatile(): Promise<void> {
    const { logId, session } = get();
    if (logId == null || session == null || early) return Promise.resolve();
    return deps.kvSet(volatileKey(logId), JSON.stringify(volatile())).catch(() => {});
  }

  /** Finish / discard: a pending draft save must not re-create the kv entry. */
  function cancelNotesTimer() {
    if (notesTimer) clearTimeout(notesTimer);
    notesTimer = null;
  }

  /** Rest not picked here follows the routine, so an edit to it mid-workout counts; "for all" beats both. */
  function mergeRestDefaults(defaults: Record<number, number>) {
    const { restSeconds: cur, restPicked, restForAll } = get();
    const next = { ...cur };
    let changed = false;
    for (const [key, stored] of Object.entries(defaults)) {
      const id = Number(key);
      const value = restForAll ?? stored;
      if (next[id] !== value && !restPicked.includes(id)) {
        next[id] = value;
        changed = true;
      }
    }
    if (changed) set({ restSeconds: next });
  }

  /** Pause, rest and notes kept through a kill. A busy database is asked again: a blank would replace them. */
  async function readVolatile(logId: number): Promise<string | null> {
    for (let i = 0; ; i += 1) {
      try {
        return await deps.kvGet(volatileKey(logId));
      } catch {
        if (i >= OPEN_RETRIES) return null;
        await new Promise((r) => setTimeout(r, deps.openRetryMs ?? 250));
      }
    }
  }

  const restMissing = () => (get().session?.sets ?? []).some((s) => get().restSeconds[s.exerciseId] === undefined);

  /**
   * Read the rest times again while some are missing. They are read beside the
   * rows, so a workout opened a moment after it started could get none: the
   * header then said "Off" while every tick ran the 90 s default.
   */
  async function fillRest(gen: number, logId: number): Promise<void> {
    for (let i = 0; i < OPEN_RETRIES && restMissing(); i += 1) {
      if (i > 0) await new Promise((r) => setTimeout(r, deps.openRetryMs ?? 250));
      const defaults = await deps.getRestDefaultsForSession(logId).catch(() => ({}));
      if (!isCurrent(gen, logId)) return;
      mergeRestDefaults(defaults);
    }
  }

  /** Before the routine is compared: an unread rest time would be saved to it as the 90 s default. */
  async function settleRest(): Promise<void> {
    const { logId } = get();
    if (logId != null && restMissing()) await fillRest(generation, logId);
  }

  /**
   * Records as of now: before this workout plus the sets ticked in it. Always
   * recomputed, so a slip (800 for 80) leaves no fake record once it is fixed.
   */
  function livePrs(exerciseId: number, sets: readonly SessionSet[], exceptSetId?: number): ExercisePRSummary | null {
    const base = basePrs[exerciseId];
    if (!base) return null;
    // First time on this lift: there is no record to beat yet.
    if (base.heaviestWeight <= 0 && base.best1RM <= 0) return base;
    let bests = bestsFromPrSummary(base);
    for (const x of sets) {
      if (x.exerciseId !== exerciseId || x.id === exceptSetId || !isEligiblePrSet(x)) continue;
      bests = applySetToBests(bests, x);
    }
    return {
      ...base,
      heaviestWeight: bests.heaviestWeight,
      best1RM: bests.estimated1RM,
      bestSetVolume: Math.max(base.bestSetVolume, bests.bestSetVolume),
    };
  }

  /** Bring `prs` in line with the sets on screen; unchanged lifts keep their object. */
  function syncPrs() {
    const { prs, session } = get();
    const next: Record<number, ExercisePRSummary> = {};
    let changed = Object.keys(prs).length !== Object.keys(basePrs).length;
    for (const id of Object.keys(basePrs).map(Number)) {
      const live = livePrs(id, session?.sets ?? [])!;
      const cur = prs[id];
      const same =
        cur != null &&
        cur.heaviestWeight === live.heaviestWeight &&
        cur.best1RM === live.best1RM &&
        cur.bestSetVolume === live.bestSetVolume;
      next[id] = same ? cur : live;
      if (!same) changed = true;
    }
    if (changed) set({ prs: next });
  }

  /** What last time, records and targets were read against: other workouts and units. */
  let assistStamp: string | null = null;
  async function readAssistStamp(logId: number): Promise<string | null> {
    const { unit, exerciseWeightUnits, steps } = deps.settings();
    const history = await deps.getHistoryStamp?.(logId).catch(() => null);
    return history === null ? null : JSON.stringify([history, unit, exerciseWeightUnits, steps]);
  }

  function unitFor(refKey: string | null | undefined): Unit {
    const { unit, exerciseWeightUnits } = deps.settings();
    return resolveWeightUnit(exerciseWeightUnits, refKey, unit);
  }

  async function loadAssistFull(gen: number, s: SessionWorkout): Promise<void> {
    const run = (assistRun += 1);
    const { unit, exerciseWeightUnits, showSessionGhost, steps } = deps.settings();
    const ids = [...new Set(s.sets.map((x) => x.exerciseId))];
    for (const id of ids) assistKnown.add(id);
    // Read first: a change during the reads below shows up as a new stamp.
    const stamp = await readAssistStamp(s.id);
    const loaded = await Promise.all([
      deps.getLastSetsForExercises(ids),
      deps.getExercisePRSummaries(ids),
      // The workout's own gym sets the load step (#243); untagged = standard plates.
      deps.getSessionSuggestions(ids, s.templateId, unit, exerciseWeightUnits, { gymUuid: s.gymUuid ?? null, now: s.startedAt, steps }),
      showSessionGhost
        ? deps.getSessionGhost({
            templateId: s.templateId,
            name: s.templateId ? null : s.name,
            beforeStartedAt: s.startedAt,
            excludeLogId: s.id,
          })
        : Promise.resolve(null),
    ]).catch(() => forget(ids));
    if (!loaded || run !== assistRun || !isCurrent(gen, s.id)) return;
    const [lastMap, prMap, sug, ghost] = loaded;
    assistStamp = stamp;
    basePrs = prMap;
    set({
      lastSets: lastMap,
      suggestions: Object.fromEntries(sug.map((x) => [x.exerciseId, x])),
      ghost,
    });
    syncPrs();
    void prefillTargets(s.id, sug);
  }

  /**
   * Rows start at the "Aim for" target (UI pass, logging A), each set at its
   * own: once per exercise and workout, before any of its sets is ticked. The
   * exercises already filled are kept in kv ('1' = all of them, from older
   * versions), so a reopen never overwrites what the user typed since.
   */
  function prefillTargets(logId: number, sug: TrainingSuggestion[]): Promise<void> {
    prefillQueue = prefillQueue.then(() => fillTargets(logId, sug)).catch(() => {});
    return prefillQueue;
  }

  async function fillTargets(logId: number, sug: TrainingSuggestion[]): Promise<void> {
    if (sug.length === 0) return;
    const key = `session-prefilled:${logId}`;
    const stored = await deps.kvGet(key).catch(() => '1');
    if (stored === '1') return;
    const filled = new Set<number>(stored ? (JSON.parse(stored) as number[]) : []);
    const fresh = sug.filter((t) => !filled.has(t.exerciseId));
    if (get().logId !== logId || fresh.length === 0) return;
    await deps.kvSet(key, JSON.stringify([...filled, ...fresh.map((t) => t.exerciseId)])).catch(() => {});
    if (get().logId !== logId) return;
    // Read after the waits: the person may have typed or ticked meanwhile.
    const sets = get().session?.sets ?? [];
    const writes: Promise<unknown>[] = [];
    for (const t of fresh) {
      const working = sets.filter((x) => x.exerciseId === t.exerciseId && (x.setType ?? 'working') === 'working');
      if (sets.some((x) => x.exerciseId === t.exerciseId && x.completed)) continue;
      working.forEach((x, i) => {
        const aim = targetAt(t.sets, i);
        if (!aim || touched.has(x.id) || (x.weight === aim.weight && x.reps === aim.reps)) return;
        const patch = { weight: aim.weight, reps: aim.reps };
        engine.patchSet(x.id, patch);
        writes.push(engine.writeSet(x.id, patch, 'Could not fill the target'));
      });
    }
    await Promise.all(writes);
  }

  /**
   * A failed assist read (e.g. a busy database) un-marks its ids so the next
   * refresh fetches them again; otherwise prev/PRs stay blank until reopen.
   */
  function forget(ids: number[]): null {
    for (const id of ids) assistKnown.delete(id);
    return null;
  }

  let prefillQueue: Promise<void> = Promise.resolve();

  /** #157: fetch assist only for exercises it has never seen, then merge. */
  async function loadAssistFor(gen: number, logId: number, ids: number[]): Promise<void> {
    if (ids.length === 0) return;
    for (const id of ids) assistKnown.add(id);
    const { session } = get();
    const { unit, exerciseWeightUnits, steps } = deps.settings();
    const loaded = await Promise.all([
      deps.getLastSetsForExercises(ids),
      deps.getExercisePRSummaries(ids),
      deps.getSessionSuggestions(ids, session?.templateId ?? null, unit, exerciseWeightUnits, { gymUuid: session?.gymUuid ?? null, now: session?.startedAt, steps }),
    ]).catch(() => forget(ids));
    if (!loaded || !isCurrent(gen, logId)) return;
    const [lastMap, prMap, sug] = loaded;
    basePrs = { ...basePrs, ...prMap };
    set((s) => ({
      lastSets: { ...s.lastSets, ...lastMap },
      suggestions: { ...s.suggestions, ...Object.fromEntries(sug.map((x) => [x.exerciseId, x])) },
    }));
    syncPrs();
    void prefillTargets(logId, sug);
  }

  /**
   * The rows as stored, never older than the screen: pending edits land first,
   * and a tick made while SQLite was answering means reading again. Without
   * this, a slow read put a set back to unticked and the next tap really
   * unticked it.
   */
  async function readRows(logId: number): Promise<SessionWorkout | null> {
    for (let i = 1; ; i += 1) {
      rowsSeq = writeSeq;
      await writesSettled();
      const s = await deps.getWorkoutLog(logId);
      if (rowsSeq === writeSeq || i >= READ_TRIES) return s;
    }
  }

  async function loadRows(gen: number, logId: number): Promise<SessionWorkout | null> {
    const s = await readRows(logId);
    if (!isCurrent(gen, logId)) return null;
    set({ session: s, loading: false });
    syncPrs();
    return s;
  }

  /** Every queued set write has landed (failures already toasted). */
  const writesSettled = () => Promise.all([...setQueues.values()]).then(() => undefined);

  function reloadRows() {
    const { logId } = get();
    // A failed read keeps the rows on screen; they were typed there.
    if (logId != null) loadRows(generation, logId).catch(() => {});
  }

  /** End the running rest when the set that started it matches. */
  function endRestOf(match: (s: SessionSet) => boolean) {
    const from = get().session?.sets.find((s) => s.id === restSetId);
    if (!from || !match(from)) return;
    restSetId = null;
    ui.stopRest();
  }

  /** Queue `write` behind this set's earlier writes; it never rejects. */
  function enqueueWrite(setId: number, write: () => Promise<void>): Promise<void> {
    writeSeq += 1;
    const next = (setQueues.get(setId) ?? Promise.resolve()).then(write);
    setQueues.set(setId, next);
    void next.then(() => {
      if (setQueues.get(setId) === next) setQueues.delete(setId);
    });
    return next;
  }

  /**
   * After the log closed: carry the workout's changes to its routine per
   * the user's choice (rest-only tweaks apply without asking) and say what
   * happened in the one "Workout saved" toast. A routine write failing never
   * un-saves the workout.
   */
  async function settleRoutine(
    logId: number,
    plan: RoutinePlan | null,
    choice: RoutineChoice,
    /** Said first when Finish did something the person should know about. */
    note: string | null,
  ): Promise<void> {
    const toast = ui.toast;
    const saved = (about?: string, action?: { label: string; onPress: () => void }) =>
      toast({
        title: 'Workout saved',
        description: [note, about].filter(Boolean).join(' ') || undefined,
        variant: 'success',
        durationMs: action || note ? 6000 : undefined,
        action,
      });
    if (!plan || plan.diff.changes.length === 0) return saved();
    const { routine, slots, diff } = plan;
    const restOnly = !diff.structural;
    const restChanges = diff.changes.filter((c) => c.kind === 'rest');
    // "Keep" declines the structural changes only. Rest is a tweak that saves
    // without asking (ROUTINE-CHANGES.md), so it still lands on the routine
    // as it was; dropping it here lost the user's rest timers silently.
    const keepWithRest = !restOnly && choice === 'keep' && restChanges.length > 0;
    if (!restOnly && choice === 'keep' && !keepWithRest) return saved(`${routine.name} is unchanged.`);
    const next = keepWithRest
      ? routine.slots.map((r) => {
          const rest = restChanges.find((c) => c.exerciseId === r.exerciseId);
          return {
            exerciseId: r.exerciseId,
            sets: r.sets,
            restSeconds: rest && rest.kind === 'rest' ? rest.to : r.restSeconds,
            warmups: r.warmups ?? 0,
          };
        })
      : nextRoutineRows(routine.slots, slots, diff, deps.settings().defaultRestSeconds);
    try {
      if (!restOnly && choice === 'copy') {
        const copy = await deps.routines.saveCopy(logId, routine.templateId, next, routine.estimatedMinutes);
        return saved(copy ? `Saved as a new routine: ${copy.name}` : undefined);
      }
      const restWrite = restOnly || keepWithRest;
      const applied = await deps.routines.update(routine.templateId, next, restWrite ? 'workout-rest' : 'workout-update');
      if (!applied) return saved();
      const undo = applied.versionId == null
        ? undefined
        : {
            label: 'Undo',
            onPress: () => {
              void deps.routines.restore(applied.versionId as number).then(
                (ok) => toast({ title: ok ? `${applied.name} restored` : 'Could not undo', variant: ok ? 'info' : 'destructive' }),
                () => toast({ title: 'Could not undo', variant: 'destructive' }),
              );
            },
          };
      return saved(
        keepWithRest
          ? `${applied.name} kept; rest times saved.`
          : restOnly
            ? `Rest times saved to ${applied.name}.`
            : `${applied.name} updated for next time.`,
        undo,
      );
    } catch {
      toast({
        title: 'Workout saved',
        description: [note, `Couldn't update ${routine.name}. Your workout is safe.`].filter(Boolean).join(' '),
        variant: 'warning',
      });
    }
  }

  const engine = {
    store,

    bindUi(next: SessionEngineUi): () => void {
      ui = next;
      return () => {
        if (ui === next) ui = NOOP_UI;
      };
    },

    /**
     * Mount a session. Same id = keep state (reopen renders instantly, then
     * refresh); a different id resets everything, including rest seeding
     * (#168) — nothing is keyed to "first session only".
     */
    open(logId: number, cached?: SessionWorkout | null): Promise<void> {
      if (get().logId === logId) return engine.refresh();
      const run = engine.load(logId, cached);
      opening = run.catch(() => {});
      return run;
    },

    /** open() for another workout than the one on screen. */
    async load(logId: number, cached?: SessionWorkout | null): Promise<void> {
      generation += 1;
      const gen = generation;
      assistRun += 1;
      assistKnown = new Set();
      setQueues.clear();
      touched = new Set();
      askedFor = new Set();
      basePrs = {};
      lastTick = null;
      restSetId = null;
      assistStamp = null;
      terminal = null;
      if (notesTimer) clearTimeout(notesTimer);
      notesTimer = null;
      const mine: NonNullable<typeof early> = { rest: {} };
      early = mine;
      set({ ...IDLE, logId, session: cached ?? null, loading: cached == null, notesDraft: cached?.notes ?? '' });

      const [first, rawVolatile, defaults] = await Promise.all([
        readRows(logId),
        readVolatile(logId),
        // Missing defaults are filled by the next refresh; never sink open().
        deps.getRestDefaultsForSession(logId).catch(() => ({})),
      ]).catch((e: unknown) => {
        if (early === mine) early = null;
        throw e;
      });
      if (!isCurrent(gen, logId)) return;
      // A session opened right after it was started (Home's suggested card)
      // could read as missing for a moment and showed "Workout not found"
      // while it was live. Re-read briefly before believing it; if it is
      // still gone, report it so the cause can be traced.
      let s = first;
      for (let i = 0; s == null && i < OPEN_RETRIES; i += 1) {
        await new Promise((r) => setTimeout(r, deps.openRetryMs ?? 250));
        if (!isCurrent(gen, logId)) return;
        s = await readRows(logId);
      }
      // Ticked on the cached rows after they were read: read them again.
      if (s != null && rowsSeq !== writeSeq) s = await readRows(logId);
      if (!isCurrent(gen, logId)) return;
      if (s == null) captureError(new Error('session missing on open'), { where: 'session-open', logId });
      const saved = parseVolatile(rawVolatile, s?.startedAt);
      // Changed on the cached rows while the rest was read: that is newer.
      const onScreen = get();
      const changed =
        Object.keys(mine.rest).length > 0 || mine.notes !== undefined || onScreen.pausedAt != null || onScreen.totalPausedMs > 0 || onScreen.skipped.length > 0 || Object.keys(onScreen.replaced).length > 0;
      early = null;
      restSetId ??= saved?.restSetId ?? null;
      set({
        session: s,
        loading: false,
        pausedAt: saved?.pausedAt ?? onScreen.pausedAt,
        totalPausedMs: (saved?.totalPausedMs ?? 0) + onScreen.totalPausedMs,
        restSeconds: { ...saved?.restSeconds, ...mine.rest },
        restPicked: [...new Set([...(saved?.restPicked ?? []), ...onScreen.restPicked])],
        restForAll: onScreen.restForAll ?? saved?.restForAll ?? null,
        // A saved draft beats the committed notes: it is newer by definition.
        notesDraft: mine.notes ?? saved?.notesDraft ?? s?.notes ?? '',
        skipped: [...new Set([...(saved?.skipped ?? []), ...onScreen.skipped])],
        replaced: { ...saved?.replaced, ...onScreen.replaced },
      });
      if (changed) void persistVolatile();
      mergeRestDefaults(defaults);
      if (s) await Promise.all([fillRest(gen, logId), loadAssistFull(gen, s)]);
    },

    /** Focus return (pick/reorder screens wrote directly): rows + new-id assist + rest. */
    async refresh(): Promise<void> {
      const { logId } = get();
      if (logId == null) return;
      const gen = generation;
      const [s, defaults] = await Promise.all([
        loadRows(gen, logId),
        deps.getRestDefaultsForSession(logId).catch(() => ({})),
      ]);
      if (!isCurrent(gen, logId)) return;
      mergeRestDefaults(defaults);
      if (!s) return;
      // Yesterday's workout was fixed or deleted, or the unit switched: read all of it again.
      const stamp = await readAssistStamp(logId);
      if (!isCurrent(gen, logId)) return;
      if (assistStamp != null && stamp != null && stamp !== assistStamp) return loadAssistFull(gen, s);
      const unseen = [...new Set(s.sets.map((x) => x.exerciseId))].filter((id) => !assistKnown.has(id));
      await loadAssistFor(gen, logId, unseen);
    },

    /**
     * The workout's gym changed (session chip): reload the row and recompute
     * assist, since suggestions step by the gym's plates (#243).
     */
    async refreshAssist(): Promise<void> {
      const { logId } = get();
      if (logId == null) return;
      const gen = generation;
      const s = await loadRows(gen, logId);
      if (s && isCurrent(gen, logId)) await loadAssistFull(gen, s);
    },

    /** #164: serialize writes per set; failure toasts and reloads truth. */
    writeSet(setId: number, patch: SetPatch, failTitle: string): Promise<void> {
      return enqueueWrite(setId, () =>
        deps.updateSet(setId, patch).catch(() => {
          ui.toast({ title: failTitle, variant: 'destructive' });
          reloadRows();
        }),
      );
    },

    /** Resolves once every queued set write has settled (tests, finish). */
    async flushWrites(): Promise<void> {
      await Promise.all([...setQueues.values()]);
    },

    patchSet(setId: number, patch: Partial<SessionSet>) {
      set((s) => ({ session: mapSets(s.session, (x) => ({ ...x, ...patch }), setId) }));
      syncPrs();
    },

    changeWeight(setId: number, weight: number) {
      touched.add(setId);
      engine.patchSet(setId, { weight });
      void engine.writeSet(setId, { weight }, 'Could not save weight');
    },
    changeReps(setId: number, reps: number) {
      touched.add(setId);
      engine.patchSet(setId, { reps });
      void engine.writeSet(setId, { reps }, 'Could not save reps');
    },
    changeRpe(setId: number, rpe: number | null) {
      engine.patchSet(setId, { rpe });
      void engine.writeSet(setId, { rpe }, 'Could not save RPE');
    },
    /** "Dirty reps" (WORKOUT-SETS.md): form broke; coaching reads it as max effort. */
    changeRepQuality(setId: number, repQuality: RepQuality | null) {
      engine.patchSet(setId, { repQuality });
      void engine.writeSet(setId, { repQuality }, 'Could not save set');
    },

    changeSetType(setId: number, setType: SetType) {
      engine.patchSet(setId, { setType });
      void engine.writeSet(setId, { setType }, 'Could not save set type');
    },

    /**
     * A set ticked without its numbers still counts as done, so say so once
     * instead of blocking the tick: no reps on any lift, or no weight on one
     * that has a load. Bodyweight, bands and unknown equipment are left alone.
     */
    askForMissing(target: Pick<SetEntry, 'reps' | 'weight' | 'setType' | 'exerciseId'> & { exerciseName: string }) {
      if (target.setType === 'failure') return;
      const missing = target.reps <= 0 ? 'reps' : target.weight <= 0 && ui.isLoaded?.(target.exerciseId) ? 'weight' : null;
      const key = `${missing}:${target.exerciseId}`;
      if (!missing || askedFor.has(key)) return;
      askedFor.add(key);
      ui.toast({
        title: missing === 'reps' ? 'That set has no reps yet' : 'That set has no weight yet',
        description: `Tap the dash next to ${target.exerciseName} to add ${missing === 'reps' ? 'them' : 'it'}.`,
        variant: 'info',
      });
    },

    toggleComplete(setId: number) {
      const { session, restSeconds, skipped } = get();
      const target = session?.sets.find((x) => x.id === setId);
      if (!session || !target) return;
      const next = !target.completed;
      const at = now();
      // A double tap would log the set and take it straight back off.
      if (!next && lastTick?.setId === setId && Math.abs(at - lastTick.at) < DOUBLE_TAP_MS) return;
      lastTick = next ? { setId, at } : null;
      touched.add(setId);
      // null = not read yet, which is not the same as Off.
      const restSec = next ? (restSeconds[target.exerciseId] ?? null) : null;
      engine.patchSet(setId, { completed: next, restSeconds: restSec });
      void engine.writeSet(setId, { completed: next, restSeconds: restSec }, 'Could not save set');
      if (!next) {
        if (get().justDoneSetId === setId) set({ justDoneSetId: null });
        // Ticked by accident: the rest it started is not a rest either.
        if (restSetId === setId) {
          restSetId = null;
          ui.stopRest();
        }
        return;
      }
      set({ justDoneSetId: setId });
      // Lifting again: a paused clock would keep standing still beside a running rest.
      engine.resume();

      // Celebrate only a genuine record against prior history.
      const pr = livePrs(target.exerciseId, session.sets, setId);
      if (pr && (pr.heaviestWeight > 0 || pr.best1RM > 0)) {
        const prior = bestsFromPrSummary(pr);
        const entry = {
          exerciseId: target.exerciseId,
          weight: target.weight,
          reps: target.reps,
          completed: true,
          setType: target.setType,
          createdAt: now(),
        };
        const kinds = detectSetRecords(entry, prior, { requirePriorHistory: true }).filter(isCelebrationPrKind);
        if (kinds.length > 0) {
          ui.celebrate();
          ui.toast({
            title: 'New PR!',
            description: `${target.exerciseName} · ${formatWeight(target.weight, unitFor(target.exerciseRefKey))} × ${target.reps} · ${formatCelebrationKinds(kinds, target.reps)}`,
            variant: 'success',
          });
        }
      }

      engine.askForMissing(target);

      if (!deps.settings().autoStartRest) return;
      // A partner exercise skipped for today must not hold the superset's rest.
      const nextSets = session.sets
        .filter((s) => s.exerciseId === target.exerciseId || !skipped.includes(s.exerciseId))
        .map((s) => (s.id === setId ? { ...s, completed: true } : s));
      const decision = shouldStartRestAfterComplete(nextSets, setId, get().replaced);
      if (!decision.start) return;
      // Only ever the time the header shows; "Off" there means no timer.
      const start = (seconds: number | undefined) => {
        if (seconds === undefined || seconds <= 0) return;
        set({ restKind: decision.kind });
        restSetId = setId;
        void persistVolatile();
        // Silent replace, like Strong/Hevy: the timer bar shows the restart.
        ui.startRest(seconds);
      };
      const known = restSeconds[target.exerciseId];
      if (known !== undefined) return start(known);
      // Ticked before the rest times were read: read them, then decide.
      const { logId } = get();
      const gen = generation;
      if (logId == null) return;
      const tickedAt = at;
      void fillRest(gen, logId).then(() => {
        if (!isCurrent(gen, logId) || lastTick?.setId !== setId || lastTick.at !== tickedAt) return;
        const late = get().restSeconds[target.exerciseId];
        if (late === undefined) return;
        engine.patchSet(setId, { restSeconds: late });
        void engine.writeSet(setId, { restSeconds: late }, 'Could not save set');
        start(late);
      });
    },

    async applyLoad(exerciseId: number, weight: number, reps?: number): Promise<void> {
      const groupSets = get().session?.sets.filter((s) => s.exerciseId === exerciseId) ?? [];
      const target = groupSets.find((s) => !s.completed) ?? groupSets.at(-1);
      if (!target) return;
      const patch = reps != null && reps > 0 ? { weight, reps } : { weight };
      touched.add(target.id);
      engine.patchSet(target.id, patch);
      await engine.writeSet(target.id, patch, 'Could not apply load');
    },

    /** "Use 62.5 kg": Incline's own weight instead of the coach's, in the rows still to do. */
    async takeOwnWeight(exerciseId: number): Promise<TrainingSuggestion['coach']> {
      const coach = get().suggestions[exerciseId]?.coach;
      if (!coach) return undefined;
      const own = coach.instead;
      set((s) => ({ suggestions: { ...s.suggestions, [exerciseId]: own } }));
      await engine.applyTargets(exerciseId, own.sets);
      return coach;
    },

    /**
     * One-tap "use the suggestion": every unfinished working set takes its own
     * target (warm-ups keep their lighter load) and Undo puts back exactly
     * what each set held before.
     */
    async applyTargets(exerciseId: number, targets: readonly { weight: number; reps: number }[]): Promise<number> {
      const working = (get().session?.sets ?? []).filter(
        (s) => s.exerciseId === exerciseId && (s.setType ?? 'working') === 'working',
      );
      const open = working.flatMap((s, i) => {
        const aim = targetAt(targets, i);
        return s.completed || !aim ? [] : [{ set: s, patch: { weight: aim.weight, reps: aim.reps } }];
      });
      if (open.length === 0) return 0;
      const before = open.map(({ set: s }) => ({ id: s.id, weight: s.weight, reps: s.reps }));
      for (const o of open) {
        touched.add(o.set.id);
        engine.patchSet(o.set.id, o.patch);
      }
      const aims = describeTargets(open.map((o) => o.patch), unitFor(open[0].set.exerciseRefKey));
      ui.toast({
        title: `${open.length} set${open.length === 1 ? '' : 's'} set to ${aims}`,
        action: {
          label: 'Undo',
          onPress: () => {
            const rows = get().session?.sets ?? [];
            for (const [i, b] of before.entries()) {
              // Logged or changed since: that is the person's own number now.
              const cur = rows.find((x) => x.id === b.id);
              const { patch } = open[i];
              if (!cur || cur.completed || cur.weight !== patch.weight || cur.reps !== patch.reps) continue;
              const back = { weight: b.weight, reps: b.reps };
              engine.patchSet(b.id, back);
              void engine.writeSet(b.id, back, 'Could not undo');
            }
          },
        },
      });
      await Promise.all(open.map((o) => engine.writeSet(o.set.id, o.patch, 'Could not apply load')));
      return open.length;
    },

    setRest(exerciseId: number, seconds: number) {
      if (early) early.rest[exerciseId] = seconds;
      set((s) => ({
        restSeconds: { ...s.restSeconds, [exerciseId]: seconds },
        restPicked: [...new Set([...s.restPicked, exerciseId])],
      }));
      if (seconds <= 0) endRestOf((s) => s.exerciseId === exerciseId);
      void persistVolatile();
    },

    setRestForAll(seconds: number) {
      const map: Record<number, number> = {};
      for (const s of get().session?.sets ?? []) map[s.exerciseId] = seconds;
      if (early) early.rest = map;
      set({ restSeconds: map, restPicked: Object.keys(map).map(Number), restForAll: seconds });
      if (seconds <= 0) {
        restSetId = null;
        ui.stopRest();
      }
      void persistVolatile();
    },

    /** An exercise swapped for another: the new one is up today and rests as long as the old one did. */
    onReplaced(logId: number, fromId: number, toId: number) {
      if (get().logId !== logId) return;
      engine.unskipExercise(toId);
      if (fromId !== toId) {
        set((s) => ({ replaced: { ...s.replaced, [toId]: fromId } }));
        void persistVolatile();
      }
      const { restSeconds, restPicked } = get();
      const seconds = restSeconds[fromId];
      if (seconds === undefined || restPicked.includes(toId)) return;
      engine.setRest(toId, seconds);
    },

    async addSet(exerciseId: number): Promise<void> {
      const { logId } = get();
      if (logId == null) return;
      // New rows copy the last set's values from SQLite: let typed edits land first.
      await writesSettled();
      const working = (get().session?.sets ?? []).filter(
        (s) => s.exerciseId === exerciseId && (s.setType ?? 'working') === 'working',
      );
      const targets = get().suggestions[exerciseId]?.sets ?? [];
      const prev = working.at(-1);
      const aim = targets[working.length];
      // Still following the targets: the new set takes its own, not a copy of the last.
      const following = prev != null && Math.abs(prev.weight - (targets[working.length - 1]?.weight ?? -1)) < 0.01;
      await deps.addSet(logId, exerciseId).then(
        async (id) => {
          if (aim && following) await deps.updateSet(id, { weight: aim.weight, reps: aim.reps }).catch(() => {});
          reloadRows();
        },
        () => ui.toast({ title: 'Could not add set', variant: 'destructive' }),
      );
    },

    /** A drop right under `setId`, ~20% lighter (WORKOUT-SETS.md "Drop sets"). */
    async addDrop(setId: number): Promise<void> {
      const target = get().session?.sets.find((s) => s.id === setId);
      if (!target) return;
      await writesSettled();
      await deps.addDropSet(setId, unitFor(target.exerciseRefKey), get().suggestions[target.exerciseId]?.steps).then(reloadRows, () => {
        ui.toast({ title: 'Could not add drop set', variant: 'destructive' });
      });
    },

    async addWarmUp(exerciseId: number): Promise<void> {
      const { logId } = get();
      if (logId == null) return;
      // New rows copy the last set's values from SQLite: let typed edits land first.
      await writesSettled();
      await deps.addWarmUpSet(logId, exerciseId).then(reloadRows, () => {
        ui.toast({ title: 'Could not add warm-up', variant: 'destructive' });
      });
    },

    pushUndo(kind: UndoEntry['kind'], label: string, setIds: number[]): UndoEntry {
      const entry: UndoEntry = { id: (undoSeq += 1), kind, label, setIds };
      set((s) => ({ undo: [...s.undo, entry].slice(-UNDO_LIMIT) }));
      return entry;
    },

    /** #167: every removal gets its own entry; Undo restores that one. */
    async undo(entryId?: number): Promise<boolean> {
      const stack = get().undo;
      const entry = entryId == null ? stack.at(-1) : stack.find((e) => e.id === entryId);
      if (!entry) return false;
      set((s) => ({ undo: s.undo.filter((e) => e.id !== entry.id) }));
      const ok = await entry.setIds
        .reduce<Promise<void>>((p, id) => p.then(() => deps.restoreSet(id)), Promise.resolve())
        .then(
          () => true,
          () => false,
        );
      const { logId } = get();
      if (logId != null) {
        const s = await loadRows(generation, logId);
        if (s && entry.kind === 'exercise') {
          const ids = [...new Set(s.sets.map((x) => x.exerciseId))].filter((id) => !assistKnown.has(id));
          void loadAssistFor(generation, logId, ids);
        }
      }
      if (!ok) ui.toast({ title: 'Could not undo', variant: 'destructive' });
      else if (entry.kind === 'exercise') ui.toast({ title: entry.label.replace(/ removed$/, ' restored'), variant: 'success' });
      return ok;
    },

    removeSet(setId: number) {
      const target = get().session?.sets.find((s) => s.id === setId);
      if (!target) return;
      endRestOf((s) => s.id === setId);
      set((s) => (s.session ? { session: { ...s.session, sets: s.session.sets.filter((x) => x.id !== setId) } } : {}));
      syncPrs();
      // Queued behind any in-flight edit on this set, so the delete lands last.
      void enqueueWrite(setId, () =>
        deps.removeSet(setId).then(
          () => {
            const entry = engine.pushUndo('set', 'Set removed', [setId]);
            ui.toast({
              title: 'Set removed',
              variant: 'info',
              durationMs: 5000,
              action: { label: 'Undo', onPress: () => void engine.undo(entry.id) },
            });
          },
          () => {
            ui.toast({ title: 'Could not delete set', variant: 'destructive' });
            reloadRows();
          },
        ),
      );
    },

    async removeExercise(exerciseId: number, name: string): Promise<void> {
      const { logId } = get();
      if (logId == null) return;
      await deps.removeExerciseFromWorkout(logId, exerciseId).then(
        ({ removed, setIds }) => {
          endRestOf((s) => s.exerciseId === exerciseId);
          // Added again later, it is wanted: not collapsed as skipped.
          engine.unskipExercise(exerciseId);
          reloadRows();
          const label = `${name} removed`;
          const entry = engine.pushUndo('exercise', label, setIds);
          ui.toast({
            title: label,
            description:
              removed > 0
                ? `${removed} set${removed === 1 ? '' : 's'} left this session. Your routine is untouched.`
                : undefined,
            variant: 'info',
            durationMs: 6000,
            action: { label: 'Undo', onPress: () => void engine.undo(entry.id) },
          });
        },
        () => {
          ui.toast({ title: 'Could not remove exercise', variant: 'destructive' });
        },
      );
    },

    /** Set an exercise aside for today: its card collapses, the routine keeps it. */
    skipExercise(exerciseId: number) {
      if (get().skipped.includes(exerciseId)) return;
      set((s) => ({ skipped: [...s.skipped, exerciseId] }));
      void persistVolatile();
    },

    unskipExercise(exerciseId: number) {
      if (!get().skipped.includes(exerciseId)) return;
      set((s) => ({ skipped: s.skipped.filter((id) => id !== exerciseId) }));
      void persistVolatile();
    },

    /**
     * How this workout differs from its routine, for the finish prompt.
     * Null for a workout without a routine or when the routine is gone; throws
     * when it could not be read, which is not the same.
     */
    async routinePlan(): Promise<RoutinePlan | null> {
      if (get().session?.templateId == null) return null;
      await settleRest();
      const { session, restSeconds, restPicked, skipped, replaced } = get();
      if (!session || session.templateId == null) return null;
      const routine = await deps.routines.get(session.templateId);
      if (!routine) return null;
      const light = (await deps.isLightWorkout?.(session.id)) ?? false;
      // Rest nobody picked here says nothing: writing it back would undo an edit made to the routine meanwhile.
      const own = new Set(routine.slots.map((r) => r.exerciseId));
      const done = sessionSlots(session, restSeconds, skipped);
      const slots = (light ? fullSetCounts(done, routine.slots, replaced) : done).map((x) =>
        own.has(x.exerciseId) && !restPicked.includes(x.exerciseId) ? { ...x, restSeconds: null } : x,
      );
      return { routine, slots, diff: diffSessionAgainstRoutine(routine.slots, slots) };
    },

    pause() {
      if (get().pausedAt != null) return;
      set({ pausedAt: now() });
      void persistVolatile();
    },

    resume() {
      const { pausedAt, totalPausedMs } = get();
      if (pausedAt == null) return;
      set({ pausedAt: null, totalPausedMs: totalPausedMs + Math.max(0, now() - pausedAt) });
      void persistVolatile();
    },

    /** #170: draft persists (debounced) so navigate-away / kill keeps it. */
    setNotesDraft(text: string) {
      if (early) early.notes = text;
      set({ notesDraft: text });
      if (notesTimer) clearTimeout(notesTimer);
      notesTimer = setTimeout(() => {
        notesTimer = null;
        void persistVolatile();
      }, notesDebounceMs);
    },

    /** Blur / collapse / unmount: commit the draft to the log row. */
    async commitNotes(): Promise<void> {
      const { logId, session, notesDraft } = get();
      if (logId == null || !session) return;
      // Still opening and nothing typed: there is no draft yet, only a blank.
      if (early && early.notes === undefined) return;
      if (notesTimer) clearTimeout(notesTimer);
      notesTimer = null;
      await persistVolatile();
      if (notesDraft === (session.notes ?? '')) return;
      await deps.updateWorkoutNotes(logId, notesDraft).then(
        () => set((s) => (s.session ? { session: { ...s.session, notes: notesDraft } } : {})),
        () => {},
      );
    },

    /**
     * Finish. Returns true when the log closed. Guarded (#142) and refuses an
     * empty workout (#172). Idempotent while in flight: a second call joins.
     */
    finish(choice: RoutineChoice = 'keep'): Promise<boolean> {
      if (terminal) return terminal;
      const { logId, session } = get();
      if (logId == null || session == null) return Promise.resolve(false);
      const block = finishBlock(session);
      if (block) {
        ui.toast({ title: 'Nothing to save yet', description: block.message, variant: 'warning' });
        return Promise.resolve(false);
      }
      set({ finishing: true });
      ui.stopRest();
      cancelNotesTimer();
      const finishedAt = now();
      // Notes ride in finish's transaction (#141): a kill can no longer save
      // the notes and leave the log open, and the volatile kv entry is
      // deleted in the same commit.
      // The plan reads the workout before finish drops its open sets.
      let plan: RoutinePlan | null = null;
      let planUnread = false;
      // Finished while still opening: wait for the pause and notes kept from before.
      const run = opening
        .then(() => engine.flushWrites())
        .then(async () => {
          plan = await engine
            .routinePlan()
            .catch(() => engine.routinePlan())
            .catch(() => {
              planUnread = true;
              return null;
            });
        })
        .then(() => {
          const state = get();
          const pausedMs = pausedMsAt(state, finishedAt);
          const notes = state.notesDraft.trim();
          // Notes the person emptied are sent too, or the old text comes back.
          const withNotes = notes !== '' || (state.session?.notes ?? '') !== '';
          return deps.finishWorkout(logId, withNotes ? { pausedMs, notes } : { pausedMs });
        })
        .then(
          async (closed) => {
            set({ undo: [] });
            const endedAt = closed?.endedAtLastSet ?? null;
            const notes = [
              closed?.restored ? 'It was deleted on another device. Your sets are back.' : null,
              endedAt == null
                ? null
                : `It was left open, so it ends at your last set, ${formatTimeOfDay(endedAt)}. Edit the workout to change that.`,
              planUnread ? 'Your routine could not be read, so it is unchanged.' : null,
            ].filter(Boolean);
            await settleRoutine(logId, plan, choice, notes.join(' ') || null);
            return true;
          },
          () => {
            terminal = null;
            set({ finishing: false });
            ui.toast({ title: 'Could not save workout', description: 'Please try again.', variant: 'destructive' });
            return false;
          },
        );
      terminal = run;
      return run;
    },

    discard(): Promise<boolean> {
      if (terminal) return terminal;
      const { logId } = get();
      if (logId == null) return Promise.resolve(false);
      set({ discarding: true });
      ui.stopRest();
      cancelNotesTimer();
      const run = engine
        .flushWrites()
        .then(() => deps.discardWorkout(logId))
        .then(
          () => {
            set({ undo: [] });
            return true;
          },
          () => {
            terminal = null;
            set({ discarding: false });
            ui.toast({ title: 'Could not discard workout', variant: 'destructive' });
            return false;
          },
        );
      terminal = run;
      return run;
    },
  };
  return engine;
}

export type SessionEngine = ReturnType<typeof createSessionEngine>;
