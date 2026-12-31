import { describe, expect, it } from 'vitest';

import { inboxAppHref, inboxWebHref } from '@/contracts/inbox/items';
import { answeredText, applyLines, draftLines, minutesText, parseSuggestion, sentText, sinceText, startsOn, suggestionLines, type CurrentRow, type SuggestedRow, type Suggestion } from '@/contracts/people/suggestions';

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const row = (n: number, name: string, more: Partial<SuggestedRow> = {}): SuggestedRow => ({
  id: id(n), ref: `catalog:${name}`, name, make: null, sets: 4, repsMin: 8, repsMax: 10, restSeconds: 90, warmupSets: 0, notes: '', kg: null, ...more,
});
const mine = (r: SuggestedRow, more: Partial<CurrentRow> = {}): CurrentRow => ({
  id: r.id, ref: r.ref, name: r.name, sets: r.sets, repsMin: r.repsMin, repsMax: r.repsMax, restSeconds: r.restSeconds, warmupSets: r.warmupSets, notes: r.notes, changedAt: null, ...more,
});
const words = { coach: (kg: number) => `${kg} kg`, own: (kg: number) => `${kg} kg`, usual: () => 62.5 };

const [barbell, pulldown, curl] = [row(1, 'Row'), row(2, 'Pulldown'), row(3, 'Curl')];
const face = row(4, 'Face pull', { sets: 3, repsMin: 12, repsMax: 15 });
const before = [barbell, pulldown, curl];
const suggestion: Suggestion = { routine: id(9), name: 'Pull day', before, after: [{ ...barbell, kg: 60 }, { ...pulldown, sets: 3 }, curl, face] };
const current = before.map((r) => mine(r));
const all = (s: Suggestion, now: CurrentRow[]) => new Set(suggestionLines(s, now, words).map((l) => l.key));

describe('a coach’s suggestion, line by line', () => {
  it('shows old and new for what changed, and nothing else', () => {
    expect(suggestionLines(suggestion, current, words).map((l) => [l.name, l.to, l.was, startsOn(l)])).toEqual([
      ['Row', '60 kg', 'now 62.5 kg', true],
      ['Pulldown', '3 sets', 'now 4 sets', true],
      ['Face pull', '3 × 12–15', 'New exercise', true],
    ]);
  });

  it('leaves a line alone that was changed since, and says when', () => {
    const now = [current[0]!, mine(pulldown, { sets: 5, changedAt: new Date(2027, 0, 5, 9).getTime() }), current[2]!];
    const line = suggestionLines(suggestion, now, words)[1]!;
    expect(line).toMatchObject({ to: '3 sets', was: 'now 5 sets', since: 'changed' });
    expect(startsOn(line)).toBe(false);
    expect(sinceText(line, new Date(2027, 0, 7, 9).getTime(), 'en')).toBe('You changed this on Tuesday');
    expect(sinceText({ ...line, changedAt: new Date(2027, 0, 7, 1).getTime() }, new Date(2027, 0, 7, 9).getTime())).toBe('You changed this today');
  });

  it('keeps my own change to another part of the same line', () => {
    const now = [current[0]!, mine(pulldown, { restSeconds: 180, notes: 'wide grip' }), current[2]!];
    expect(suggestionLines(suggestion, now, words)[1]).toMatchObject({ since: null });
    expect(applyLines(suggestion, now, words, all(suggestion, now))[1]).toMatchObject({ sets: 3, restSeconds: 180, notes: 'wide grip' });
  });

  it('does only what is ticked', () => {
    const next = applyLines(suggestion, current, words, new Set([pulldown.id]));
    expect(next.map((r) => [r.name, r.sets, r.kg])).toEqual([['Row', 4, null], ['Pulldown', 3, null], ['Curl', 4, null]]);
    expect(applyLines(suggestion, current, words, new Set())).toHaveLength(3);
  });

  it('puts a new exercise after the one it follows', () => {
    const s = { ...suggestion, after: [barbell, face, pulldown, curl] };
    expect(applyLines(s, current, words, all(s, current)).map((r) => [r.name, r.mine])).toEqual([['Row', true], ['Face pull', false], ['Pulldown', true], ['Curl', true]]);
    const first = { ...suggestion, after: [face, ...before] };
    expect(applyLines(first, current, words, all(first, current))[0]!.name).toBe('Face pull');
  });

  it('puts it last when nothing the coach knew is left to line up with', () => {
    const own = mine(row(7, 'Pull-Up'));
    expect(applyLines({ ...suggestion, before: [], after: [face] }, [own], words, new Set([face.id])).map((r) => r.name)).toEqual(['Pull-Up', 'Face pull']);
  });

  it('never adds an exercise twice that is there already', () => {
    const own = mine(face, { id: id(7), sets: 2 });
    const lines = suggestionLines(suggestion, [...current, own], words);
    expect(lines.at(-1)).toMatchObject({ kind: 'change', since: 'added', to: '3 sets', was: 'now 2 sets' });
    expect(applyLines(suggestion, [...current, own], words, all(suggestion, [...current, own])).filter((r) => r.name === 'Face pull')).toHaveLength(1);
    expect(suggestionLines(suggestion, [...current, mine(face)], words).some((l) => l.name === 'Face pull')).toBe(false);
  });

  it('takes an exercise out, and asks when it was changed since', () => {
    const s = { ...suggestion, after: [barbell, pulldown] };
    expect(suggestionLines(s, current, words)).toEqual([expect.objectContaining({ kind: 'remove', name: 'Curl', to: 'Taken out', since: null })]);
    expect(suggestionLines(s, [current[0]!, current[1]!, mine(curl, { sets: 6 })], words)[0]!.since).toBe('changed');
    expect(suggestionLines(s, current.slice(0, 2), words)).toEqual([]);
    expect(applyLines(s, current, words, new Set([curl.id])).map((r) => r.name)).toEqual(['Row', 'Pulldown']);
  });

  it('brings back what I took out only when I say so', () => {
    const line = suggestionLines(suggestion, [current[0]!, current[2]!], words).find((l) => l.name === 'Pulldown')!;
    expect(line).toMatchObject({ kind: 'add', since: 'removed', was: 'Not in your routine' });
    expect(startsOn(line)).toBe(false);
  });

  it('moves the coach’s rows and leaves mine in place', () => {
    const s = { ...suggestion, after: [curl, barbell, pulldown] };
    const own = mine(row(8, 'Plank'));
    const now = [current[0]!, own, current[1]!, current[2]!];
    expect(suggestionLines(s, now, words)).toEqual([expect.objectContaining({ kind: 'order', was: 'Curl, then Row', since: null })]);
    expect(applyLines(s, now, words, new Set(['order'])).map((r) => r.name)).toEqual(['Curl', 'Plank', 'Row', 'Pulldown']);
  });

  it('says how much longer it takes', () => {
    const next = applyLines(suggestion, current, words, new Set([face.id]));
    expect(minutesText(current, next)).toMatch(/^About \d+ min longer$/);
    expect(minutesText(current, current)).toBe('Takes as long as now');
  });

  it('keeps a coach’s weight that is what they lifted, and compares with the real one', () => {
    const at61 = { ...words, coach: (kg: number) => `${Math.round(kg / 2.5) * 2.5} kg`, usual: () => 61 };
    expect(suggestionLines({ ...suggestion, after: [{ ...barbell, kg: 60 }, pulldown, curl] }, current, at61)).toMatchObject([{ to: '60 kg', was: 'now 61 kg' }]);
    expect(draftLines(before, [{ ...barbell, kg: 60 }, pulldown, curl], 'metric')).toMatchObject([{ to: '60 kg', was: 'Next time' }]);
  });

  it('takes what the phone’s own editor makes: 20 sets, 10 warm-ups, a note on two lines', () => {
    const big = { ...barbell, sets: 20, warmupSets: 10, notes: 'slow down\nstraps' };
    const read = parseSuggestion({ ...suggestion, before: [big, pulldown], after: [pulldown] })!;
    expect(read.before[0]).toMatchObject({ sets: 20, warmupSets: 10, notes: 'slow down\nstraps' });
    expect(suggestionLines(read, [mine({ ...big, notes: 'slow down\nstraps ' }), mine(pulldown)], words)).toMatchObject([{ kind: 'remove', since: null }]);
  });

  it('refuses a suggestion it can’t read in full', () => {
    expect(parseSuggestion(JSON.parse(JSON.stringify(suggestion)))).toEqual(suggestion);
    expect(parseSuggestion({ ...suggestion, after: [] })).toBeNull();
    expect(parseSuggestion({ ...suggestion, after: [{ ...barbell, sets: 400 }] })).toBeNull();
    expect(parseSuggestion({ ...suggestion, after: [barbell, barbell] })).toBeNull();
    expect(parseSuggestion({ ...suggestion, after: [{ ...barbell, ref: null }] })).toBeNull();
    expect(parseSuggestion(null)).toBeNull();
  });

  it('shows the coach the same lines, in the unit of the person coached', () => {
    const lines = draftLines(before, [{ ...barbell, kg: 45.359237 }, pulldown, curl], 'imperial');
    expect(lines).toMatchObject([{ name: 'Row', to: '100 lb', was: 'Next time' }]);
    expect(draftLines(before, before, 'metric')).toEqual([]);
  });

  it('opens from the inbox in the app, and is no dead link on the web', () => {
    const note = { link: 'coach_suggestion', data: { suggestion: id(5) } } as const;
    expect(inboxAppHref(note)).toBe(`/(app)/coach/suggestion/${id(5)}`);
    expect(inboxAppHref({ ...note, data: { suggestion: '../settings' } })).toBeNull();
    expect(inboxWebHref(note)).toBeNull();
  });

  it('tells me what became of it', () => {
    const s = { taken: 0, total: 2 };
    expect([answeredText({ ...s, status: 'open' }), answeredText({ ...s, status: 'part', taken: 1 }), answeredText({ ...s, total: 1, status: 'applied' }), answeredText({ ...s, status: 'kept' })]).toEqual(['2 changes', '1 of 2 changes applied', '1 change applied', 'Kept yours']);
  });

  it('tells the coach where it stands', () => {
    const s = { status: 'open', seen: false, taken: 0, total: 3 } as const;
    expect([sentText(s), sentText({ ...s, seen: true }), sentText({ ...s, status: 'part', taken: 1 }), sentText({ ...s, status: 'kept' })]).toEqual(['Not opened', 'Opened', '1 of 3 applied', 'Kept own version']);
  });
});
