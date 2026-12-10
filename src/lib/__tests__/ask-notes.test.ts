import { describe, expect, it } from 'vitest';

import { NOTE_COOLDOWN_DAYS, pickAskNote, type AskNoteInput, type AskNotePlan } from '@/contracts/coaching/ask-notes';

const day = (y: number, m: number, d: number, h = 9) => new Date(y, m - 1, d, h).getTime();
const midnight = (y: number, m: number, d: number) => new Date(y, m - 1, d).getTime();

// Wed 2026-12-09, 9:00. Plan week 3 started Mon 2026-12-07.
const NOW = day(2026, 12, 9);
const plan = (over: Partial<AskNotePlan> = {}): AskNotePlan => ({
  name: 'Get strong',
  finished: false,
  week: 3,
  phase: 'build',
  phases: [
    { week: 1, phase: 'base' },
    { week: 2, phase: 'build' },
    { week: 3, phase: 'build' },
  ],
  weekStart: midnight(2026, 12, 7),
  days: [
    { date: midnight(2026, 12, 7), status: 'done' },
    { date: midnight(2026, 12, 8), status: 'missed' },
    { date: midnight(2026, 12, 10), status: 'upcoming' },
  ],
  ...over,
});
const input = (over: Partial<AskNoteInput> = {}): AskNoteInput => ({
  now: NOW,
  plan: plan(),
  stalls: [{ exerciseKey: 'bench', name: 'Bench press', sessions: 5, status: 'open' }],
  shown: [],
  ...over,
});

describe('pickAskNote', () => {
  it('puts a recent missed session first, naming the day', () => {
    const n = pickAskNote(input());
    expect(n?.kind).toBe('missed');
    expect(n?.title).toBe("You missed Tuesday's session");
    expect(n?.id).toBe('missed:2026-12-08');
  });

  it('forgets a missed session after two days', () => {
    expect(pickAskNote(input({ now: day(2026, 12, 11) }))?.kind).toBe('stall');
  });

  it('announces a new phase in its first two days only', () => {
    const p = plan({ phase: 'peak', phases: [{ week: 2, phase: 'build' }, { week: 3, phase: 'peak' }], days: [] });
    expect(pickAskNote(input({ plan: p, now: day(2026, 12, 8) }))?.title).toBe('Peak week starts');
    expect(pickAskNote(input({ plan: p, now: day(2026, 12, 9) }))?.kind).toBe('stall');
  });

  it('says nothing about a finished plan', () => {
    expect(pickAskNote(input({ plan: plan({ finished: true }) }))?.kind).toBe('stall');
  });

  it('picks the longest open stall, skipping ones already being fixed', () => {
    const n = pickAskNote(
      input({
        plan: null,
        stalls: [
          { exerciseKey: 'squat', name: 'Squat', sessions: 9, status: 'proposed' },
          { exerciseKey: 'row', name: 'Row', sessions: 4, status: 'open' },
          { exerciseKey: 'bench', name: 'Bench press', sessions: 6, status: 'open' },
        ],
      }),
    );
    expect(n?.title).toBe('Bench press has stalled');
    expect(n?.ask).toContain('6 sessions');
  });

  it('shows at most one note a day', () => {
    expect(pickAskNote(input({ shown: [{ id: 'other', at: day(2026, 12, 9, 7) }] }))).toBeNull();
  });

  it('skips a note shown within the cooldown, then moves on', () => {
    const shown = [{ id: 'missed:2026-12-08', at: day(2026, 12, 8) }];
    expect(pickAskNote(input({ shown }))?.kind).toBe('stall');
    const stallShown = [{ id: 'stall:bench', at: NOW - (NOTE_COOLDOWN_DAYS - 1) * 86_400_000 }];
    expect(pickAskNote(input({ plan: null, shown: stallShown }))).toBeNull();
    const old = [{ id: 'stall:bench', at: NOW - (NOTE_COOLDOWN_DAYS + 1) * 86_400_000 }];
    expect(pickAskNote(input({ plan: null, shown: old }))?.kind).toBe('stall');
  });

  it('is quiet with nothing to say', () => {
    expect(pickAskNote(input({ plan: null, stalls: [] }))).toBeNull();
  });
});
