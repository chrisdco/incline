import { describe, expect, it } from 'vitest';

import { milestonePass } from '@/lib/notifications/nudge-rules';

describe('milestonePass', () => {
  const statuses = [{ id: 'a', unlocked: true }, { id: 'b', unlocked: true }, { id: 'c', unlocked: false }];
  it('waits for the history before the first pass', () => {
    expect(milestonePass({ primed: false, historyReady: false, seenIds: [], statuses })).toEqual({ ping: [], seen: null });
  });
  it('notes what is already unlocked without a ping', () => {
    expect(milestonePass({ primed: false, historyReady: true, seenIds: [], statuses })).toEqual({ ping: [], seen: ['a', 'b'] });
  });
  it('pings only what is new after that', () => {
    expect(milestonePass({ primed: true, historyReady: true, seenIds: ['a'], statuses })).toEqual({ ping: ['b'], seen: ['a', 'b'] });
  });
});
