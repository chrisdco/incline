import { describe, expect, it } from 'vitest';

import { runExclusive } from '@/lib/run-exclusive';

function gate() {
  let open = () => {};
  const wait = new Promise<void>((resolve) => { open = resolve; });
  return { wait, open };
}

describe('runExclusive', () => {
  it('runs once more, with the newest task, when asked while running', async () => {
    const flag = { current: false };
    const ran: string[] = [];
    const g = gate();
    const first = runExclusive(flag, async () => { await g.wait; ran.push('first'); });
    await runExclusive(flag, async () => { ran.push('second'); });
    await runExclusive(flag, async () => { ran.push('third'); });
    expect(ran).toEqual([]);
    g.open();
    await first;
    expect(ran).toEqual(['first', 'third']);
    expect(flag.current).toBe(false);
    await runExclusive(flag, async () => { ran.push('later'); });
    expect(ran).toEqual(['first', 'third', 'later']);
  });

  it('still runs the waiting task after a failed one', async () => {
    const flag = { current: false };
    const ran: string[] = [];
    const g = gate();
    const first = runExclusive(flag, async () => { await g.wait; throw new Error('no'); });
    await runExclusive(flag, async () => { ran.push('next'); });
    g.open();
    await expect(first).rejects.toThrow('no');
    expect(ran).toEqual(['next']);
    expect(flag.current).toBe(false);
  });
});
