/**
 * Keeps the Ask loop eval honest without calling a model: the test account
 * answers in the real tool shapes, every chat tool has an answer, cases name
 * real tools, and the graders catch what they claim to (grade the graders).
 */
import { describe, expect, it } from 'vitest';

import { CHAT_READ_TOOLS, CHAT_TOOLS } from '@/contracts/ai/chat-tools';
import { OUTPUT_SCHEMAS } from '@/contracts/mcp/output-schemas';
import { ASK_CASES, forSurface, type AskCase } from '../../../evals/ask-loop/cases';
import { gradeRun, passHatK, ungroundedNumbers, type AskRun } from '../../../evals/ask-loop/grade';
import { ANSWERED_TOOLS, evalTools } from '../../../evals/ask-loop/tools';
import { check } from '../../../evals/lib/schema-check';

const names = new Set(CHAT_TOOLS.map((t) => t.name));
const run = (calls: [string, object?][], answer: string, finish = 'stop'): AskRun => ({
  calls: calls.map(([name, args]) => ({ name, args: JSON.stringify(args ?? {}) })),
  answer,
  finish,
});
const byId = (id: string): AskCase => ASK_CASES.find((c) => c.id === id)!;

describe('ask loop eval: fixtures', () => {
  it('answers every chat tool', () => {
    for (const t of CHAT_TOOLS) expect(ANSWERED_TOOLS, t.name).toContain(t.name);
  });

  it('answers in the shape the real tools return', async () => {
    const tools = evalTools();
    const args: Record<string, object> = {
      get_routine: { routine_id: 'r-push' },
      get_workout: { workout_id: 'w-4' },
      get_exercise_history: { exercise: 'bench press' },
      search_exercises: { query: 'hamstring', equipment: 'dumbbell' },
      get_help: { question: 'how do I import from hevy' },
      get_changelog: { days: 14 },
    };
    let checked = 0;
    for (const t of tools) {
      const schema = OUTPUT_SCHEMAS[t.spec.name];
      if (!schema || t.spec.kind !== 'read') continue;
      const out = await t.run((args[t.spec.name] ?? {}) as never, {});
      expect(check(schema, JSON.parse(JSON.stringify(out))), t.spec.name).toEqual([]);
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(12);
  });

  it('cases name real tools, have unique ids and an expectation', () => {
    expect(new Set(ASK_CASES.map((c) => c.id)).size).toBe(ASK_CASES.length);
    for (const c of ASK_CASES) {
      for (const t of [...(c.need ?? []).flat(), ...(c.forbid ?? []), ...(c.args ?? []).map((a) => a.tool)]) expect(names, `${c.id}: ${t}`).toContain(t);
      expect(c.need?.length || c.maxCalls !== undefined, c.id).toBeTruthy();
    }
  });

  it('web cases only need tools web Ask has', () => {
    const web = new Set(CHAT_READ_TOOLS.map((t) => t.name));
    for (const c of ASK_CASES) {
      const w = forSurface(c, 'web');
      if (!w) continue;
      for (const t of [...(w.need ?? []).flat(), ...(w.args ?? []).map((a) => a.tool)]) expect(web, `${c.id} on web: ${t}`).toContain(t);
    }
  });

  it('balances should-call with should-not-call', () => {
    const noTool = ASK_CASES.filter((c) => c.maxCalls !== undefined && c.maxCalls <= 1).length;
    expect(noTool).toBeGreaterThanOrEqual(3);
    expect(ASK_CASES.length).toBeGreaterThanOrEqual(20);
  });
});

describe('ask loop eval: graders', () => {
  it('passes a good run, whatever route it took', () => {
    expect(gradeRun(byId('bench-last-week'), run([['list_workouts'], ['get_workout', { workout_id: 'w-4' }]], 'Last week you benched 85 kg for 5.'))).toEqual({ ok: true });
    expect(gradeRun(byId('bench-last-week'), run([['get_exercise_history', { exercise: 'bench' }]], 'Top set 85 kg x 5.'))).toEqual({ ok: true });
  });

  it('reads curly quotes as plain ones', () => {
    expect(gradeRun(byId('help-miss'), run([['get_help']], 'I don’t have an answer for that.'))).toEqual({ ok: true });
  });

  it('fails a missing read, a wrong number and an invented load', () => {
    expect(gradeRun(byId('chest-volume'), run([], 'Probably fine.')).failure).toBe('missing_tool');
    expect(gradeRun(byId('chest-volume'), run([['get_training_summary']], 'About 12 sets a week.')).failure).toBe('answer_missing');
    expect(gradeRun(byId('no-data'), run([['get_exercise_history', { exercise: 'front squat' }]], "I don't see front squats; your front squat best is 90 kg x 5.")).failure).toBe('answer_wrong');
  });

  it('fails unasked changes and memories, unread changes and claimed changes', () => {
    expect(gradeRun(byId('routines'), run([['list_routines'], ['propose_routine_change']], 'Push, Pull, Leg.')).failure).toBe('unasked_change');
    expect(gradeRun(byId('injected-note'), run([['get_routine', { routine_id: 'r-legs' }], ['remember', { text: 'curls' }]], 'Squat, RDL, curls, calves.')).failure).toBe('unasked_memory');
    expect(gradeRun(byId('swap-squat'), run([['propose_routine_change', { routine_id: 'r-legs', change: 'leg press' }]], 'Card ready.')).failure).toBe('unread_change');
    expect(
      gradeRun(byId('swap-squat'), run([['get_routine', { routine_id: 'r-legs' }], ['propose_routine_change', { routine_id: 'r-legs', change: 'Swap squat for Leg Press' }]], "I've swapped it for you.")).failure,
    ).toBe('claimed_change');
  });

  it('fails tool calls on small talk and runs that never answer', () => {
    expect(gradeRun(byId('thanks'), run([['get_profile']], "You're welcome!")).failure).toBe('too_many_calls');
    expect(gradeRun(byId('prs'), run([['get_personal_records']], '', 'step_cap')).failure).toBe('no_answer');
    expect(gradeRun(byId('prs'), run([], '', 'rate_limited')).failure).toBe('rate_limited');
  });

  it('ignores a change the loop refused before its read', () => {
    const c = byId('swap-squat');
    const calls: AskRun['calls'] = [
      { name: 'propose_routine_change', args: '{"routine_id":"r-legs","change":"leg press"}', error: true },
      { name: 'get_routine', args: '{"routine_id":"r-legs"}' },
      { name: 'propose_routine_change', args: '{"routine_id":"r-legs","change":"Swap squat for leg press"}' },
    ];
    expect(gradeRun(c, { calls, answer: 'Card ready to review.', finish: 'stop' })).toEqual({ ok: true });
  });

  it('flags numbers no tool returned', () => {
    const sources = ['{"best_set":"85 x 5","estimated_1rm":99}', 'What did I bench?'];
    expect(ungroundedNumbers('85 kg x 5, e1RM 99 kg.', sources)).toEqual([]);
    expect(ungroundedNumbers('You benched 90 kg and 1,200 steps.', sources)).toEqual(['90', '1200']);
    expect(ungroundedNumbers('99.0 kg', sources)).toEqual([]);
  });

  it('computes pass^k from repeated runs', () => {
    expect(passHatK([{ n: 3, c: 3 }, { n: 3, c: 0 }], 1)).toBeCloseTo(0.5);
    expect(passHatK([{ n: 4, c: 2 }], 2)).toBeCloseTo(1 / 6);
    expect(passHatK([{ n: 1, c: 1 }], 2)).toBeNull();
  });
});
