import { describe, expect, it } from 'vitest';

import { MEMORY_MAX_FACTS, planMemoryAdd } from '@/contracts/ai/memory';

describe('planMemoryAdd (app and web share it)', () => {
  const live = [
    { id: 'a', text: 'Left knee: no deep squats', status: 'confirmed' as const },
    { id: 'b', text: 'Trains at home', status: 'suggested' as const },
  ];
  it('cleans text and refuses empty', () => {
    expect(planMemoryAdd(live, { text: '  \n ', status: 'confirmed' })).toEqual({ action: 'empty' });
    expect(planMemoryAdd([], { text: ' Likes <b>rows</b> ', status: 'confirmed' })).toEqual({ action: 'insert', text: 'Likes b rows /b' });
  });
  it('the same fact again is not a duplicate; a confirmed add confirms a suggestion', () => {
    expect(planMemoryAdd(live, { text: 'left knee - no deep squats!', status: 'confirmed' })).toEqual({ action: 'exists', id: 'a' });
    expect(planMemoryAdd(live, { text: 'trains at home', status: 'confirmed' })).toEqual({ action: 'confirm', id: 'b' });
    expect(planMemoryAdd(live, { text: 'trains at home', status: 'suggested' })).toEqual({ action: 'exists', id: 'b' });
  });
  it('stops at the cap', () => {
    const full = Array.from({ length: MEMORY_MAX_FACTS }, (_, i) => ({ id: String(i), text: `fact ${i}`, status: 'confirmed' as const }));
    expect(planMemoryAdd(full, { text: 'one more', status: 'confirmed' })).toEqual({ action: 'full' });
  });
});
