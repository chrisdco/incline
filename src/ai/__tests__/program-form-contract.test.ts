import { describe, expect, it } from 'vitest';

import { diffProgramSlots, parseProgramForm, type StoredProgramSlot } from '@/contracts/plans/program-form';

const R1 = '11111111-1111-4111-8111-111111111111';
const R2 = '22222222-2222-4222-8222-222222222222';
const S1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const S2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

describe('program form (web editor)', () => {
  it('needs a name and a length in range', () => {
    expect(parseProgramForm({ name: ' ', weeks: 4, slots: [] }).ok).toBe(false);
    expect(parseProgramForm({ name: 'A', weeks: 0, slots: [] }).ok).toBe(false);
    expect(parseProgramForm({ name: 'A', weeks: 17, slots: [] }).ok).toBe(false);
    expect(parseProgramForm({ name: 'A', weeks: '4', slots: [] })).toMatchObject({ ok: true, value: { weeks: 4 } });
  });

  it('rejects a slot without a routine and caps workouts per day', () => {
    expect(parseProgramForm({ name: 'A', weeks: 1, slots: [{ week: 1, day: 1, ref: { refType: 'custom', userTemplateId: 'x' } }] }).ok).toBe(false);
    const four = Array.from({ length: 4 }, () => ({ week: 1, day: 1, ref: { refType: 'custom', userTemplateId: R1 } }));
    expect(parseProgramForm({ name: 'A', weeks: 1, slots: four }).ok).toBe(false);
  });

  it('drops slots past a shortened length so the diff removes them', () => {
    const parsed = parseProgramForm({
      name: 'A',
      weeks: 1,
      slots: [
        { id: S1, week: 1, day: 1, ref: { refType: 'custom', userTemplateId: R1 } },
        { id: S2, week: 2, day: 1, ref: { refType: 'custom', userTemplateId: R1 } },
      ],
    });
    expect(parsed.ok && parsed.value.slots.map((s) => s.id)).toEqual([S1]);
  });

  it('writes only changed slots, keeps ids and seed slots, soft-deletes the rest', () => {
    const stored: StoredProgramSlot[] = [
      { id: S1, ref_type: 'custom', user_template_id: R1, seed_template_id: null, week: 1, day: 1, sort_order: 0 },
      { id: S2, ref_type: 'seed', user_template_id: null, seed_template_id: 7, week: 1, day: 3, sort_order: 0 },
    ];
    const keepAll = diffProgramSlots(
      stored,
      [
        { id: S1, week: 1, day: 1, ref: { refType: 'custom', userTemplateId: R1 } },
        { id: S2, week: 1, day: 3, ref: { refType: 'seed', seedTemplateId: 7 } },
      ],
      () => 'new',
    );
    expect(keepAll).toEqual({ upserts: [], removedIds: [] });

    const changed = diffProgramSlots(
      stored,
      [
        { id: S1, week: 1, day: 2, ref: { refType: 'custom', userTemplateId: R1 } },
        { id: null, week: 1, day: 2, ref: { refType: 'custom', userTemplateId: R2 } },
      ],
      () => 'new',
    );
    expect(changed.removedIds).toEqual([S2]);
    expect(changed.upserts.map((u) => [u.id, u.day, u.sort_order, u.isNew])).toEqual([
      [S1, 2, 0, false],
      ['new', 2, 1, true],
    ]);
  });
});
