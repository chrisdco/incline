import { describe, expect, it } from 'vitest';

import { dropTwins, gymAliasMatches, sameLiftKey, SEED_TWINS, twinOf } from '@/contracts/catalog/same-lift';
import { SEED_EXERCISES } from '@/contracts/catalog/seed-exercises';
import { rankSearch } from '@/contracts/search/exercise-search';
import { matchExercise, type ExerciseCandidate } from '@/contracts/mcp/tools';

type Row = { externalId: string; name: string; muscle: string; equipment: string; aliases?: string[] };
const rows: Row[] = [
  { externalId: 'seed:12', name: 'Triceps Cable Pushdown', muscle: 'triceps', equipment: 'cable', aliases: ['pushdown', 'tricep pushdown'] },
  { externalId: 'triceps/cable-pushdown', name: 'Cable Pushdown', muscle: 'triceps', equipment: 'cable' },
  { externalId: 'triceps/cable-pushdown-with-rope-attachment', name: 'Cable Pushdown With Rope Attachment', muscle: 'triceps', equipment: 'cable' },
  { externalId: 'pectorals/lever-seated-fly', name: 'Lever Seated Fly', muscle: 'chest', equipment: 'machine' },
  { externalId: 'lats/back-pec-stretch', name: 'Back Pec Stretch', muscle: 'back', equipment: 'bodyweight' },
  { externalId: 'seed:16', name: 'Dumbbell Fly', muscle: 'chest', equipment: 'dumbbell', aliases: ['chest fly', 'db fly'] },
];
const search = (q: string) =>
  rankSearch(q, rows, (r) => ({ name: r.name, aliases: r.aliases, muscles: [r.muscle], equipment: r.equipment, externalId: r.externalId })).map((h) => h.item.name);

describe('same lift and gym names (catalog/same-lift)', () => {
  it('finds the pec deck by the names people use', () => {
    expect(search('pec deck')[0]).toBe('Lever Seated Fly');
    expect(search('butterfly')[0]).toBe('Lever Seated Fly');
    expect(search('chest fly machine')[0]).toBe('Lever Seated Fly');
    expect(gymAliasMatches('pec deck')).toContain('pectorals/lever-seated-fly');
    expect(gymAliasMatches('squat')).toContain('glutes/barbell-full-squat');
    expect(gymAliasMatches('')).toEqual([]);
  });

  it('lists one row per lift: the built-in pushdown hides its catalog twin, variants stay', () => {
    const hits = search('pushdown');
    expect(hits).toContain('Triceps Cable Pushdown');
    expect(hits).not.toContain('Cable Pushdown');
    expect(hits).toContain('Cable Pushdown With Rope Attachment');
    // Browsing with no query hides it too.
    expect(rankSearch('', rows, (r) => ({ name: r.name, externalId: r.externalId })).map((h) => h.item.name)).not.toContain('Cable Pushdown');
  });

  it('keeps the twin when its built-in exercise is not in the list', () => {
    expect(dropTwins([{ id: 'triceps/cable-pushdown' }], (x) => x.id)).toHaveLength(1);
  });

  it('maps twins both ways to one key', () => {
    expect(sameLiftKey('triceps/cable-pushdown')).toBe('seed:12');
    expect(sameLiftKey('seed:12')).toBe('seed:12');
    expect(twinOf('seed:12')).toBe('triceps/cable-pushdown');
    expect(twinOf('triceps/cable-pushdown')).toBe('seed:12');
    expect(twinOf('triceps/cable-pushdown-with-rope-attachment')).toBeNull();
  });

  it('only pairs built-ins with a catalog twin of the same muscle family', () => {
    const seeds = new Map(SEED_EXERCISES.map(([id, , primary]) => [id, primary]));
    const family: Record<string, string[]> = {
      chest: ['pectorals'], quads: ['quads', 'glutes'], hamstrings: ['hamstrings', 'glutes'], back: ['lats', 'upper-back'],
      shoulders: ['delts'], biceps: ['biceps'], triceps: ['triceps'], core: ['abs'], traps: ['traps'], forearms: ['forearms'],
    };
    for (const [seed, ext] of Object.entries(SEED_TWINS)) {
      const muscle = seeds.get(Number(seed));
      expect(muscle, `seed ${seed}`).toBeDefined();
      expect(family[muscle!], `seed ${seed} (${muscle}) → ${ext}`).toContain(ext.split('/')[0]);
    }
  });

  it('matches typed names for AI routines (MCP / Ask) by gym name, one record per lift', () => {
    const cands: ExerciseCandidate[] = rows.map((r) => ({
      ref: { refType: 'catalog', externalId: r.externalId },
      name: r.name,
      aliases: r.aliases ?? [],
      primaryMuscle: r.muscle,
      secondaryMuscles: [],
      equipment: r.equipment,
    }));
    expect(matchExercise('pec deck', cands)?.name).toBe('Lever Seated Fly');
    expect(matchExercise('cable pushdown', cands)?.name).toBe('Triceps Cable Pushdown');
  });
});
