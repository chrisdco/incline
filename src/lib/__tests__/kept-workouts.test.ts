import { describe, expect, it } from 'vitest';

import { keptWorkoutsMessage } from '../kept-workouts';

describe('keptWorkoutsMessage', () => {
  it('says which phone did what', () => {
    expect(keptWorkoutsMessage([])).toBeNull();
    expect(keptWorkoutsMessage([{ name: 'Push', finished: 'here' }])).toMatchObject({ title: 'Kept Push', description: expect.stringMatching(/^Another phone deleted it/) });
    expect(keptWorkoutsMessage([{ name: ' ', finished: 'elsewhere' }])).toMatchObject({ title: 'Kept your workout', description: expect.stringMatching(/^You deleted it here/) });
    expect(keptWorkoutsMessage([{ name: 'A', finished: 'here' }, { name: 'B', finished: 'here' }])?.title).toBe('Kept 2 finished workouts');
  });
});
