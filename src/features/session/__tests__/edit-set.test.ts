import { describe, expect, it } from 'vitest';

import { repsEdit, weightEdit } from '../edit-set';

describe('reps typed in a finished workout', () => {
  const added = { reps: 0, completed: false };

  it('tick a set that was added', () => {
    expect(repsEdit(added, 8, false)).toEqual({ reps: 8, completed: true });
  });

  it('leave a set alone that was unticked by hand, emptied or only passed through', () => {
    expect(repsEdit({ reps: 8, completed: false }, 10, true)).toEqual({ reps: 10 });
    expect(repsEdit({ reps: 8, completed: false }, 0, false)).toEqual({ reps: 0 });
    expect(repsEdit({ reps: 8, completed: false }, 8, false)).toEqual({ reps: 8 });
  });

  it('never touch the tick of a set already done', () => {
    expect(repsEdit({ reps: 8, completed: true }, 10, false)).toEqual({ reps: 10 });
  });
});

describe('weight typed in a finished workout', () => {
  it('ticks a set that already has reps, unless it was unticked by hand or nothing changed', () => {
    const set = { weight: 60, reps: 8, completed: false };
    expect(weightEdit(set, 65, false)).toEqual({ weight: 65, completed: true });
    expect(weightEdit(set, 65, true)).toEqual({ weight: 65 });
    expect(weightEdit(set, 60, false)).toEqual({ weight: 60 });
    expect(weightEdit({ ...set, reps: 0 }, 65, false)).toEqual({ weight: 65 });
  });
});
