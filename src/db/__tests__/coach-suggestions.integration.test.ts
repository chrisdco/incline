/**
 * A coach's suggestion against the real schema (NEXT-FEATURES §4b): applied in
 * one write with a way back, its weights for one workout, and nothing decided
 * on this phone overwritten by an older copy from the server.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDbHandle } from '@/db/__tests__/sqlite-adapter';

let currentDb: TestDbHandle | null = null;

vi.mock('@/db/client', () => ({
  openDatabase: async () => currentDb,
  openWriterDatabase: async () => currentDb,
  isDatabaseReady: () => currentDb != null,
  __resetDatabaseCacheForTests: () => {},
}));
vi.mock('expo-crypto', async () => ({ randomUUID: (await import('node:crypto')).randomUUID }));
vi.mock('expo-file-system/legacy', () => ({ documentDirectory: 'file:///tmp/' }));
vi.mock('@/sync/photo-blobs', () => ({ checksumFile: async () => '', compressPhotoToJpeg: async () => '', enqueuePhotoBlob: async () => {}, localPhotoPath: () => '' }));

import type { SuggestedRow } from '@/contracts/people/suggestions';
import { __resetDeviceIdForTests } from '@/lib/device-id';

import {
  applySuggestion,
  dropCoachLoad,
  keepMine,
  linesOf,
  listOpenSuggestions,
  lookAtSuggestion,
  markSuggestionSeen,
  saveSuggestions,
  suggestionSent,
  suggestionsToSend,
  undoSuggestion,
  type LoadPrefs,
  type ServerSuggestion,
} from '../queries/coach-suggestions';
import { getTemplateSuggestions, withCoachLoad } from '../queries/coaching/suggestions';

const uuid = (n: number) => `00000000-0000-4000-8000-0000000000${n}`;
const prefs: LoadPrefs = { unit: 'metric', exerciseWeightUnits: {}, steps: {} };
const ID = uuid(90);
const DAY = 86_400_000;
const T0 = Date.UTC(2027, 0, 5, 12);

const row = (n: number, name: string, more: Partial<SuggestedRow> = {}): SuggestedRow => ({
  id: uuid(n), ref: `catalog:x:${name}`, name, make: null, sets: 3, repsMin: 8, repsMax: 10, restSeconds: 90, warmupSets: 0, notes: '', kg: null, ...more,
});
const before = [row(11, 'Row', { notes: 'slow' }), row(12, 'Pulldown'), row(13, 'Curl')];
const after = [{ ...before[0]!, kg: 61 }, { ...before[1]!, sets: 4 }, before[2]!, row(14, 'Band pull', { ref: null, make: { muscle: 'rear_delts', equipment: 'nonsense', pattern: null, category: null, compound: false } })];
const sent = (more: Partial<ServerSuggestion> = {}): ServerSuggestion => ({
  id: ID, from_name: 'Nora', target: uuid(80), title: 'Pull day', reason: 'Rows are stuck', body: { routine: uuid(80), name: 'Pull day', before, after }, total: 3,
  status: 'open', taken: 0, answer: null, seen_at: null, created_at: new Date(T0 - DAY).toISOString(), ...more,
});

let close: () => void;
const db = () => currentDb!;
const rows = () => db().getAllAsync<{ uuid: string; name: string; target_sets: number; notes: string; updated_at: number; superset_group: number | null }>(
  'SELECT te.uuid, e.name, te.target_sets, te.notes, te.updated_at, te.superset_group FROM template_exercises te JOIN exercises e ON e.id = te.exercise_id WHERE te.template_id = 1 AND te.deleted_at IS NULL ORDER BY te.sort_order',
);
const status = async () => (await db().getFirstAsync<{ status: string; waiting: string | null; taken: number }>('SELECT status, waiting, taken FROM coach_suggestions WHERE id = ?', ID))!;
async function train(id: number, at: number, kg: number, reps = 8) {
  await db().runAsync(`INSERT INTO workout_logs (id, template_id, name, started_at, ended_at, uuid, created_at, updated_at) VALUES (?, 1, 'Pull day', ?, ?, ?, 1, 1)`, id, at, at + 3_600_000, `log-${id}`);
  for (let i = 0; i < 3; i++) await db().runAsync(`INSERT INTO set_entries (workout_log_id, exercise_id, set_index, weight, reps, completed, uuid, created_at, updated_at) VALUES (?, 1, ?, ?, ?, 1, ?, 1, 1)`, id, i + 1, kg, reps, `set-${id}-${i}`);
}
const rowWeight = async (now = Date.now()) => (await getTemplateSuggestions(1, 'metric', {}, { now, readiness: null })).find((s) => s.exerciseName === 'Row')!;
const look = async () => (await lookAtSuggestion(ID, prefs))!;
const allKeys = async () => { const l = await look(); return new Set(linesOf(l.body!, l, prefs).map((x) => x.key)); };

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: T0 });
  const t = await createTestDatabase();
  currentDb = t.db;
  close = t.close;
  __resetDeviceIdForTests();
  for (const [id, name] of [[1, 'Row'], [2, 'Pulldown'], [3, 'Curl']] as const) {
    await db().runAsync(`INSERT INTO exercises (id, name, primary_muscle, movement_pattern, equipment, category, external_id, created_at, updated_at) VALUES (?, ?, 'back', 'horizontal_pull', 'barbell', 'strength', ?, 1, 1)`, id, name, `x:${name}`);
  }
  await db().runAsync(`INSERT INTO workout_templates (id, name, is_custom, uuid, estimated_minutes, created_at, updated_at) VALUES (1, 'Pull day', 1, ?, 50, 1, 1)`, uuid(80));
  for (const [i, r] of before.entries()) {
    await db().runAsync(
      `INSERT INTO template_exercises (id, template_id, exercise_id, sort_order, target_sets, target_reps_min, target_reps_max, rest_seconds, notes, superset_group, uuid, updated_at) VALUES (?, 1, ?, ?, 3, 8, 10, 90, ?, ?, ?, 1)`,
      i + 11, i + 1, i, r.notes, i > 0 ? 1 : null, r.id,
    );
  }
  await train(1, T0 - 3 * DAY, 62.5);
  await saveSuggestions([sent()]);
});
afterEach(() => {
  vi.useRealTimers();
  close();
  currentDb = null;
});

describe('a coach’s suggestion on the phone', () => {
  it('shows what would change, in weights I can load', async () => {
    const l = await look();
    expect(linesOf(l.body!, l, prefs).map((x) => [x.name, x.to, x.was])).toEqual([
      ['Row', '60 kg', 'now 62.5 kg'],
      ['Pulldown', '4 sets', 'now 3 sets'],
      ['Band pull', '3 × 8–10', 'New exercise'],
    ]);
    expect(await listOpenSuggestions()).toMatchObject([{ from: 'Nora', total: 3, templateId: 1 }]);
  });

  it('applies it in one write, and only touches the rows that change', async () => {
    const applied = (await applySuggestion(ID, await allKeys(), { [uuid(11)]: 62.5 }, prefs))!;
    expect((await rows()).map((r) => [r.name, r.target_sets, r.notes])).toEqual([['Row', 3, 'slow'], ['Pulldown', 4, ''], ['Curl', 3, ''], ['Band pull', 3, '']]);
    expect((await rows()).map((r) => r.updated_at === 1)).toEqual([true, false, true, false]);
    expect((await rows())[3]!.uuid).toBe(uuid(14));
    expect(await status()).toEqual({ status: 'applied', waiting: 'answer', taken: 3 });
    expect(await db().getFirstAsync("SELECT is_custom, equipment FROM exercises WHERE name = 'Band pull'")).toEqual({ is_custom: 1, equipment: 'other' });
    // A second tap, or a second phone that was first: nothing happens twice.
    expect(await applySuggestion(ID, new Set(), {}, prefs)).toBeNull();

    await undoSuggestion(applied);
    expect((await rows()).map((r) => [r.name, r.target_sets, r.superset_group])).toEqual([['Row', 3, null], ['Pulldown', 3, 1], ['Curl', 3, 1]]);
    expect(await status()).toMatchObject({ status: 'open', waiting: 'answer' });
    expect((await rowWeight()).coach).toBeUndefined();
    // And once more: the row it added before comes back, not a second one.
    await applySuggestion(ID, await allKeys(), {}, prefs);
    expect((await rows()).map((r) => r.name)).toEqual(['Row', 'Pulldown', 'Curl', 'Band pull']);
  });

  it('keeps what I leave out', async () => {
    await applySuggestion(ID, new Set([uuid(12)]), {}, prefs);
    expect((await rows()).map((r) => [r.name, r.target_sets])).toEqual([['Row', 3], ['Pulldown', 4], ['Curl', 3]]);
    expect(await status()).toMatchObject({ status: 'part', taken: 1 });
    expect((await rowWeight()).coach).toBeUndefined();
  });

  it('uses the coach’s weight once, and says whose it is', async () => {
    const usual = (await rowWeight()).weight;
    await applySuggestion(ID, new Set([uuid(11)]), {}, prefs);
    vi.setSystemTime(T0 + 1000);
    const s = await rowWeight();
    expect(s).toMatchObject({ weight: 60, reasonCode: 'coach_weight', coach: { from: 'Nora', instead: { weight: usual } } });
    expect(s.sets).toHaveLength(3);
    // A workout that was open when it was applied keeps its own targets.
    expect((await rowWeight(T0 - 60_000)).coach).toBeUndefined();
    // Easing off is lighter still.
    const tired = (await getTemplateSuggestions(1, 'metric', {}, { readiness: 'tired' }))[0]!;
    expect(tired.weight).toBeLessThanOrEqual(60);
    await train(2, T0 + DAY, 60);
    vi.setSystemTime(T0 + 2 * DAY);
    expect((await rowWeight()).coach).toBeUndefined();
  });

  it('never makes a reset I took heavier', async () => {
    const usual = await rowWeight();
    const load = { suggestion: ID, from: 'Nora', ref: 'catalog:x:Row', kg: 80, at: T0 };
    const day = (reasonCode: typeof usual.reasonCode) => withCoachLoad({ ...usual, weight: 70, reasonCode }, load, { min: 8, max: 10 }, 'metric', null, T0 + 1).weight;
    expect([day('plateau_reset'), day('comeback'), day(usual.reasonCode)]).toEqual([70, 70, 80]);
  });

  it('goes back to Incline’s weight when I say so', async () => {
    await applySuggestion(ID, new Set([uuid(11)]), {}, prefs);
    vi.setSystemTime(T0 + 1000);
    await dropCoachLoad((await rowWeight()).coach!);
    expect((await rowWeight()).coach).toBeUndefined();
    expect((await suggestionsToSend())[0]).toMatchObject({ status: 'part', answer: { off: ['catalog:x:Row'] } });
  });

  it('makes a new routine when mine is gone', async () => {
    await db().runAsync('UPDATE workout_templates SET deleted_at = 5 WHERE id = 1');
    expect(await look()).toMatchObject({ suggestion: { templateId: null }, current: [] });
    const applied = (await applySuggestion(ID, new Set(), {}, prefs))!;
    expect(applied.created).toBe(true);
    expect(await db().getAllAsync('SELECT target_sets FROM template_exercises WHERE template_id = ? ORDER BY sort_order', applied.templateId)).toEqual([3, 4, 3, 3].map((target_sets) => ({ target_sets })));
    await undoSuggestion(applied);
    expect(await db().getFirstAsync('SELECT id FROM workout_templates WHERE deleted_at IS NULL AND is_custom = 1')).toBeNull();
  });

  it('never lets the server’s older copy undo what I did offline', async () => {
    await markSuggestionSeen(ID);
    expect(await suggestionsToSend()).toMatchObject([{ status: 'seen' }]);
    await keepMine(ID);
    await saveSuggestions([sent()]);
    expect(await status()).toMatchObject({ status: 'kept', waiting: 'answer' });
    await saveSuggestions([]);
    expect(await status()).toMatchObject({ status: 'kept' });
    const [mine] = await suggestionsToSend();
    // Something newer happened while it was on its way.
    await suggestionSent(ID, mine!.changedAt - 1, 'kept');
    expect(await status()).toMatchObject({ waiting: 'answer' });
    await suggestionSent(ID, mine!.changedAt, 'replaced');
    expect(await status()).toEqual({ status: 'replaced', waiting: null, taken: 0 });
    await saveSuggestions([]);
    expect(await db().getFirstAsync('SELECT id FROM coach_suggestions')).toBeNull();
  });

  it('says so when I undid it here before keeping mine, and only then', async () => {
    await saveSuggestions([sent()]);
    const applied = (await applySuggestion(ID, await allKeys(), {}, prefs))!;
    await undoSuggestion(applied);
    await keepMine(ID);
    expect(await suggestionsToSend()).toMatchObject([{ status: 'kept', answer: { undone: true } }]);
    await db().runAsync('DELETE FROM coach_suggestions');
    await saveSuggestions([sent()]);
    await keepMine(ID);
    expect(await suggestionsToSend()).toMatchObject([{ status: 'kept', answer: null }]);
  });

  it('takes over an answer from my other phone, weights included', async () => {
    await saveSuggestions([sent({ status: 'applied', taken: 3, answer: { at: T0 - 1000, loads: [{ ref: 'catalog:x:Row', kg: 60 }], off: [] } })]);
    expect((await rowWeight()).weight).toBe(60);
    expect(await applySuggestion(ID, new Set([uuid(12)]), {}, prefs)).toBeNull();
    expect(await listOpenSuggestions()).toEqual([]);
  });

  it('leaves Home after two weeks', async () => {
    vi.setSystemTime(T0 + 14 * DAY);
    expect(await listOpenSuggestions()).toEqual([]);
  });
});
