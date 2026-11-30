import { describe, expect, it } from 'vitest';

import { diffRoutineRows, parseRoutineForm, type StoredRoutineRow } from '@/contracts/templates/routine-form';

const ID_A = '11111111-1111-4111-8111-111111111111';
const ID_B = '22222222-2222-4222-8222-222222222222';

const stored = (id: string, i: number, over: Partial<StoredRoutineRow> = {}): StoredRoutineRow => ({
  id,
  ref_type: 'catalog',
  catalog_external_id: `seed:${i + 1}`,
  user_exercise_id: null,
  sort_order: i,
  target_sets: 3,
  target_reps_min: 8,
  target_reps_max: 12,
  rest_seconds: 90,
  warmup_sets: 0,
  notes: '',
  superset_group: null,
  ...over,
});

const row = (id: string | null, ext: string, over: Record<string, unknown> = {}) => ({
  id,
  ref: { refType: 'catalog', externalId: ext },
  sets: 3,
  repsMin: 8,
  repsMax: 12,
  restSeconds: 90,
  warmupSets: 0,
  notes: '',
  supersetGroup: null,
  ...over,
});

describe('parseRoutineForm', () => {
  it('requires a name and clamps numbers', () => {
    expect(parseRoutineForm({ name: '  ', rows: [] }).ok).toBe(false);
    const r = parseRoutineForm({ name: 'Push', rows: [row(null, 'seed:1', { sets: 99, repsMin: 15, repsMax: 5, restSeconds: -3 })] });
    expect(r.ok && r.value.rows[0]).toMatchObject({ sets: 10, repsMin: 5, repsMax: 15, restSeconds: 0 });
  });

  it('rejects a row without a usable exercise and drops duplicate ids', () => {
    expect(parseRoutineForm({ name: 'Push', rows: [{ ref: { refType: 'custom', userExerciseId: 'nope' } }] }).ok).toBe(false);
    const r = parseRoutineForm({ name: 'Push', rows: [row(ID_A, 'seed:1'), row(ID_A, 'seed:2')] });
    expect(r.ok && r.value.rows.map((x) => x.id)).toEqual([ID_A, null]);
  });
});

describe('diffRoutineRows', () => {
  it('writes only changed, moved and new rows; soft-deletes removed ones', () => {
    const parsed = parseRoutineForm({ name: 'Push', rows: [row(ID_B, 'seed:2', { sets: 4 }), row(null, 'seed:9')] });
    if (!parsed.ok) throw new Error(parsed.error);
    const { upserts, removedIds } = diffRoutineRows([stored(ID_A, 0), stored(ID_B, 1)], parsed.value.rows, () => 'new-id');
    expect(removedIds).toEqual([ID_A]);
    expect(upserts.map((u) => [u.id, u.sort_order, u.target_sets, u.isNew])).toEqual([
      [ID_B, 0, 4, false],
      ['new-id', 1, 3, true],
    ]);
  });

  it('leaves an untouched routine alone', () => {
    const parsed = parseRoutineForm({ name: 'Push', rows: [row(ID_A, 'seed:1'), row(ID_B, 'seed:2')] });
    if (!parsed.ok) throw new Error(parsed.error);
    expect(diffRoutineRows([stored(ID_A, 0), stored(ID_B, 1)], parsed.value.rows, () => 'x')).toEqual({ upserts: [], removedIds: [] });
  });
});
