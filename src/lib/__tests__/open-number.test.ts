import { describe, expect, it, vi } from 'vitest';

import { commitOpenNumber, holdOpenNumber } from '../open-number';

describe('open number', () => {
  it('saves the typed number once, before the action that follows', () => {
    const order: string[] = [];
    holdOpenNumber(() => order.push('weight 45'));
    expect(commitOpenNumber()).toBe(true);
    order.push('tick');
    expect(commitOpenNumber()).toBe(false);
    expect(order).toEqual(['weight 45', 'tick']);
  });

  it('forgets a field that lost focus, not the one focused after it', () => {
    const first = vi.fn();
    const second = vi.fn();
    const releaseFirst = holdOpenNumber(first);
    holdOpenNumber(second);
    releaseFirst();
    commitOpenNumber();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});
