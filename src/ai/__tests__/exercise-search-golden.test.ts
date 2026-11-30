/**
 * Golden searches against a snapshot of the real catalog
 * (fixtures/catalog-search.json: name, target muscle, secondaries, equipment,
 * category). These are the relevance bar: a ranking change that fixes one
 * query and breaks another fails here. Add a case for every search a user
 * reports as wrong. Refresh the snapshot when the catalog changes.
 */
import { describe, expect, it } from 'vitest';

import catalog from './fixtures/catalog-search.json';
import { matchToken, parseQuery, prefilterTerms, rankSearch } from '../../contracts/search/exercise-search';

type Row = [name: string, target: string, secondary: string, equipment: string, category: string];
const rows = catalog as Row[];
const search = (q: string) =>
  rankSearch(q, rows, ([name, target, secondary, equipment, category]) => ({
    name,
    muscles: [target, ...secondary.split('|')],
    equipment,
    kind: category,
  })).map((r) => r.item);
const top = (q: string, n: number) => search(q).slice(0, n);

describe('vocabulary', () => {
  it('maps gym words onto the data', () => {
    expect(prefilterTerms('abs')).toEqual(expect.arrayContaining(['abs', 'core']));
    expect(prefilterTerms('pecs')).toEqual(expect.arrayContaining(['pectoral', 'chest']));
    expect(prefilterTerms('db row')).toEqual(expect.arrayContaining(['dumbbell', 'row']));
    expect(parseQuery('abs')[0].muscle).toBe(true);
    expect(parseQuery('row')[0].muscle).toBe(false);
  });

  it('matches alternatives exactly only, one step below a literal hit', () => {
    const [back] = parseQuery('back');
    expect(matchToken(back, ['lateral', 'raise'])).toBe('none');
    expect(matchToken(back, ['lat', 'pulldown'])).toBe('prefix');
    expect(matchToken(back, ['back', 'extension'])).toBe('exact');
  });
});

describe('golden searches (real catalog)', () => {
  it('"abs" finds core exercises, crunches first, no stretches', () => {
    const hits = top('abs', 10);
    expect(hits).toHaveLength(10);
    for (const [, target, , , category] of hits) {
      expect(target).toBe('core');
      expect(category).toBe('strength');
    }
    expect(hits.slice(0, 5).some(([name]) => /crunch/i.test(name))).toBe(true);
  });

  it('"pecs" and "chest" return chest exercises', () => {
    for (const q of ['pecs', 'chest']) for (const [, target] of top(q, 10)) expect(target).toBe('pectorals');
  });

  it('"back" ranks back exercises over names that only mention the word', () => {
    for (const [, target] of top('back', 10)) expect(['back', 'upper-back']).toContain(target);
  });

  it('"lats" leads with pulldowns', () => {
    expect(top('lats', 5).filter(([name]) => /pulldown/i.test(name)).length).toBeGreaterThanOrEqual(3);
  });

  it('"bench press" puts the barbell bench press in the top 3', () => {
    expect(top('bench press', 3).map(([name]) => name)).toContain('Barbell Bench Press');
  });

  it('"dumbbell chest" mixes equipment and muscle', () => {
    const hits = top('dumbbell chest', 8);
    expect(hits).toHaveLength(8);
    for (const [, target, , equipment] of hits) {
      expect(equipment).toBe('dumbbell');
      expect(target).toBe('pectorals');
    }
  });

  it('"cable abs" finds cable crunches', () => {
    for (const [name, , , equipment] of top('cable abs', 5)) {
      expect(equipment).toBe('cable');
      expect(name).toMatch(/crunch|twist|chop/i);
    }
  });

  it('shorthand: "db row" and "rdl"', () => {
    for (const [name] of top('db row', 5)) expect(name).toMatch(/^dumbbell .*row/i);
    for (const [name] of top('rdl', 2)) expect(name).toMatch(/romanian deadlift/i);
  });

  it('typos still land: "bnech"', () => {
    expect(top('bnech', 5).map(([name]) => name)).toContain('Barbell Bench Press');
  });

  it('stretches rank first when asked for', () => {
    expect(top('hamstring stretch', 1)[0][4]).toBe('mobility');
  });
});
