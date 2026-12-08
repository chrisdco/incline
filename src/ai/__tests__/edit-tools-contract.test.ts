/**
 * edit_routine / edit_program / list_programs contracts (MCP + Ask): parse
 * the arguments, plan the edit against stored rows (ids kept, changes in
 * plain lines) and shape program schedules.
 */
import { describe, expect, it } from 'vitest';

import { parseEditProgram, parseEditRoutine, TOOLS } from '@/contracts/mcp/tools';
import { CHAT_READ_TOOLS } from '@/contracts/ai/chat-tools';
import { planProgramEdit, parseProgramForm, diffProgramSlots, type NamedStoredSlot } from '@/contracts/plans/program-form';
import { scheduleLines, shapeProgramList } from '@/contracts/plans/program-list';
import { planRoutineEdit, type NamedStoredRow } from '@/contracts/templates/routine-edit';
import { diffRoutineRows } from '@/contracts/templates/routine-form';

const row = (id: string, ext: string, name: string, sort: number, extra: Partial<NamedStoredRow> = {}): NamedStoredRow => ({
  id,
  ref_type: 'catalog',
  catalog_external_id: ext,
  user_exercise_id: null,
  sort_order: sort,
  target_sets: 3,
  target_reps_min: 8,
  target_reps_max: 10,
  rest_seconds: 90,
  warmup_sets: 0,
  notes: '',
  superset_group: null,
  name,
  ...extra,
});

describe('tool registry', () => {
  it('edit tools are MCP writes, list_programs is a read Ask gets', () => {
    const byName = new Map(TOOLS.map((t) => [t.name, t]));
    expect(byName.get('edit_routine')?.annotations.readOnlyHint).toBe(false);
    expect(byName.get('edit_program')?.annotations.readOnlyHint).toBe(false);
    expect(CHAT_READ_TOOLS.map((t) => t.name)).toContain('list_programs');
    expect(CHAT_READ_TOOLS.map((t) => t.name)).not.toContain('edit_routine');
  });
});

describe('parseEditRoutine', () => {
  it('requires an id and something to change', () => {
    expect(parseEditRoutine({})).toMatchObject({ ok: false });
    expect(parseEditRoutine({ routine_id: 'r1' })).toMatchObject({ ok: false });
    expect(parseEditRoutine({ routine_id: 'r1', name: '  ' })).toMatchObject({ ok: false });
  });
  it('keeps unspecified warm-ups/notes as null and defaults apply to false', () => {
    const p = parseEditRoutine({ routine_id: 'r1', exercises: [{ exercise: 'Bench', sets: 4, reps_min: 10, reps_max: 6 }] });
    expect(p).toMatchObject({ ok: true, value: { apply: false, rows: [{ exercise: 'Bench', sets: 4, repsMin: 6, repsMax: 10, warmupSets: null, notes: null, restSeconds: 90 }] } });
  });
});

describe('parseEditProgram', () => {
  it('validates days', () => {
    expect(parseEditProgram({ program_id: 'p', days: [{ week: 1, day: 8, routine: 'A' }] })).toMatchObject({ ok: false });
    expect(parseEditProgram({ program_id: 'p', weeks: 6, apply: true })).toMatchObject({ ok: true, value: { weeks: 6, days: null, apply: true } });
  });
});

describe('planRoutineEdit', () => {
  const stored = [row('a', 'seed:1', 'Bench Press', 0, { warmup_sets: 2, notes: 'pause', superset_group: 1 }), row('b', 'seed:2', 'Row', 1), row('c', 'seed:3', 'Curl', 2)];

  it('keeps ids, warm-ups, notes and supersets on matched rows; lists the changes', () => {
    const { rows, changes } = planRoutineEdit(stored, [
      { ref: { refType: 'catalog', externalId: 'seed:2' }, name: 'Row', sets: 3, repsMin: 8, repsMax: 10, restSeconds: 90 },
      { ref: { refType: 'catalog', externalId: 'seed:1' }, name: 'Bench Press', sets: 4, repsMin: 6, repsMax: 8, restSeconds: 120 },
      { ref: { refType: 'catalog', externalId: 'seed:9' }, name: 'Dip', sets: 3, repsMin: 10, repsMax: 10, restSeconds: 60 },
    ]);
    expect(rows.map((r) => r.id)).toEqual(['b', 'a', null]);
    expect(rows[1]).toMatchObject({ warmupSets: 2, notes: 'pause', supersetGroup: 1 });
    expect(changes).toEqual(['Bench Press: 3×8–10 → 4×6–8, rest 90s → 120s', 'Add Dip: 3×10, rest 60s', 'Remove Curl', 'Reorder exercises']);
  });

  it('an identical list changes nothing and the diff writes nothing', () => {
    const next = stored.map((r) => ({ ref: { refType: 'catalog' as const, externalId: r.catalog_external_id! }, name: r.name, sets: 3, repsMin: 8, repsMax: 10, restSeconds: 90 }));
    const plan = planRoutineEdit(stored, next);
    expect(plan.changes).toEqual([]);
    const diff = diffRoutineRows(stored, plan.rows, () => 'new');
    expect(diff).toEqual({ upserts: [], removedIds: [] });
  });
});

describe('planProgramEdit', () => {
  const slot = (id: string, week: number, day: number, tpl: string | null, name: string, seed?: number): NamedStoredSlot => ({
    id,
    ref_type: seed ? 'seed' : 'custom',
    user_template_id: tpl,
    seed_template_id: seed ?? null,
    week,
    day,
    sort_order: 0,
    name,
  });
  const S1 = 'aaaaaaaa-0000-4000-8000-000000000001';
  const S2 = 'aaaaaaaa-0000-4000-8000-000000000002';
  const S3 = 'aaaaaaaa-0000-4000-8000-000000000003';
  const UP = '11111111-1111-4111-8111-111111111111';
  const LO = '22222222-2222-4222-8222-222222222222';
  const stored = [slot(S1, 1, 1, UP, 'Upper'), slot(S2, 1, 3, LO, 'Lower'), slot(S3, 2, 5, null, 'bundled workout', 7)];

  it('keeps matching slots and bundled ones, lists adds and removes', () => {
    const plan = planProgramEdit(stored, [
      { week: 1, day: 1, routineId: UP, name: 'Upper' },
      { week: 1, day: 4, routineId: LO, name: 'Lower' },
    ], 4);
    expect(plan.changes).toEqual(['Week 1 Thu: add Lower', 'Week 1 Wed: remove Lower']);
    expect(plan.slots.map((s) => s.id).sort()).toEqual([null, S1, S3].sort());
    const form = parseProgramForm({ name: 'P', weeks: 4, slots: plan.slots });
    expect(form.ok).toBe(true);
    if (form.ok) expect(diffProgramSlots(stored, form.value.slots, () => 'n').removedIds).toEqual([S2]);
  });

  it('shortening drops slots past the new length', () => {
    const plan = planProgramEdit(stored, null, 1);
    expect(plan.changes).toEqual(['1 workout past week 1 removed']);
    expect(plan.slots.map((s) => s.id)).toEqual([S1, S2]);
  });
});

describe('shapeProgramList', () => {
  it('folds identical weeks and marks the active week', () => {
    const slots = [1, 2, 3].flatMap((w) => [
      { week: w, day: 1, sortOrder: 0, name: 'Upper' },
      { week: w, day: 4, sortOrder: 0, name: w === 3 ? 'Deload' : 'Lower' },
    ]);
    expect(scheduleLines(4, slots)).toEqual(['Weeks 1-2: Mon Upper, Thu Lower', 'Week 3: Mon Upper, Thu Deload', 'Week 4: rest']);
    const out = shapeProgramList([{ id: 'p', name: 'Block', description: '', weeks: 4, activeSinceDay: 100, slots }], 109);
    expect(out.programs[0]).toMatchObject({ id: 'p', active: true, current_week: 2 });
  });
});
