import { describe, expect, it } from 'vitest';

import {
  shouldEscalate,
  ESCALATE_AT,
  trimHistory,
  toolCallNames,
  TRIM_TOOL_RESULT_CHARS,
  TRIM_NOTE,
  decisionInput,
  parseNoulScores,
  pickTools,
  poolShare,
  routeFor,
  toolQuestions,
  toolsAlreadyCalled,
  type ModelRow,
} from '@/contracts/ai/routing';

const slots = [
  { id: 'primary', baseUrl: 'https://groq', apiKey: 'k', model: 'env-20b', reasoningEffort: 'low' },
  { id: 'fallback', baseUrl: 'https://gemini', apiKey: 'k2', model: 'env-lite' },
];
const row = (o: Partial<ModelRow>): ModelRow => ({ id: 'r', slot: 'primary', model: null, tools: true, uses: ['chat'], priority: 10, enabled: true, pool: null, ...o });

describe('model routing', () => {
  const rows = [
    row({ id: 'chat-120b', model: '120b', pool: 'groq-120b', reasoning_effort: 'low' }),
    row({ id: 'chat-lite', slot: 'fallback', model: 'lite', priority: 20, pool: 'gemini-lite' }),
    row({ id: 'deep', slot: 'fallback', model: 'hydrogen', uses: ['chat_deep'], tiers: ['owner'], priority: 1, pool: 'gemini-hydrogen' }),
    row({ id: 'note-20b', model: '20b', uses: ['narrate'], tools: false, priority: 10, pool: 'groq-20b' }),
    row({ id: 'plans', model: '120b', uses: ['plan_build', 'plan_edit'], tools: false, priority: 10, pool: 'groq-120b' }),
  ];

  it('routes each use to its own rows with their pools and reasoning', () => {
    const chat = routeFor(rows, 'chat', { tier: 'friend', slots });
    expect(chat.map((r) => [r.row, r.model, r.pool, r.reasoningEffort])).toEqual([
      ['chat-120b', '120b', 'groq-120b', 'low'],
      ['chat-lite', 'lite', 'gemini-lite', undefined],
    ]);
    expect(routeFor(rows, 'narrate', { tier: 'friend', slots }).map((r) => r.row)).toEqual(['note-20b']);
    expect(routeFor(rows, 'plan_build', { tier: 'friend', slots }).map((r) => r.row)).toEqual(['plans']);
  });

  it('puts the deep rows first for the owner only, with normal chat behind them', () => {
    expect(routeFor(rows, 'chat', { tier: 'owner', slots, deep: true }).map((r) => r.row)).toEqual(['deep', 'chat-120b', 'chat-lite']);
    expect(routeFor(rows, 'chat', { tier: 'friend', slots, deep: true }).map((r) => r.row)).toEqual(['chat-120b', 'chat-lite']);
    expect(routeFor(rows, 'chat', { tier: 'owner', slots }).map((r) => r.row)).toEqual(['chat-120b', 'chat-lite']);
  });

  it('keeps the old "task" wildcard and the env fallback', () => {
    expect(routeFor([row({ id: 't', uses: ['task'], tools: false })], 'template_edit', { tier: 'friend', slots }).map((r) => r.row)).toEqual(['t']);
    const env = routeFor([], 'narrate', { tier: 'friend', slots });
    expect(env.map((r) => [r.id, r.pool, r.reasoningEffort])).toEqual([
      ['primary', null, 'low'],
      ['fallback', null, undefined],
    ]);
  });

  it('measures a pool by its fuller cap', () => {
    expect(poolShare({ rpd: 1000, tpd: 200_000, requests: 100, tokens: 150_000 })).toBe(0.75);
    expect(poolShare({ rpd: null, tpd: null, requests: 9, tokens: 9 })).toBe(0);
    expect(poolShare({ rpd: 10, tpd: null, requests: 12, tokens: 0 })).toBe(1);
  });
});

describe('Ask tool picking', () => {
  const tool = (name: string, description = `${name} reads things. More detail.`) => ({ type: 'function', function: { name, description, parameters: {} } });
  const tools = ['get_profile', 'list_workouts', 'get_readiness', 'remember', 'propose_routine_change'].map((n) => tool(n));

  it('asks one short yes/no question per tool', () => {
    const q = toolQuestions(tools);
    expect(Object.keys(q)).toEqual(['get_profile', 'list_workouts', 'get_readiness', 'remember', 'propose_routine_change']);
    expect(q.list_workouts!.type).toBe('noul');
    expect(q.list_workouts!.instructions).toContain('list_workouts reads things.');
    expect(q.list_workouts!.instructions).not.toContain('More detail');
  });

  it('judges the latest question with the previous reply, never tool data', () => {
    const input = decisionInput([
      { role: 'user', content: 'old question' },
      { role: 'assistant', content: 'Here is your plan.' },
      { role: 'user', content: 'make it shorter' },
      { role: 'assistant', content: null, tool_calls: [{ function: { name: 'get_routine' } }] },
      { role: 'tool', content: '<tool_data>secret</tool_data>' },
    ]);
    expect(input).toBe('Assistant said: Here is your plan.\n\nUser asks: make it shorter');
    expect(decisionInput([{ role: 'system', content: 'x' }])).toBeNull();
  });

  it('keeps likely, always-on and already-called tools; fails open', () => {
    const scores = { get_profile: 0.01, list_workouts: 0.9, get_readiness: 0.05, remember: 0.1, propose_routine_change: 0.3 };
    const kept = pickTools(tools, scores, new Set(['remember'])).map((t) => t.function.name);
    expect(kept).toEqual(['get_profile', 'list_workouts', 'remember', 'propose_routine_change']);
    expect(pickTools(tools, null, new Set())).toHaveLength(5);
    expect(toolsAlreadyCalled([{ role: 'assistant', content: null, tool_calls: [{ function: { name: 'remember' } }] }])).toEqual(new Set(['remember']));
  });

  it('reads Decisions API answers and rejects odd ones', () => {
    expect(parseNoulScores({ answers: { a: { noul: 0.8, confidence: 0.9 }, b: { noul: 2 }, c: { noul: 'x' } } })).toEqual({ a: 0.8, b: 1 });
    expect(parseNoulScores({ answers: {} })).toBeNull();
    expect(parseNoulScores(null)).toBeNull();
  });
});

describe('trimHistory', () => {
  const long = 'x'.repeat(5_000);
  const msgs = [
    { role: 'user', content: 'first question' },
    { role: 'assistant', content: null, tool_calls: [{ id: 'a', function: { name: 'list_workouts' } }] },
    { role: 'tool', content: long, tool_call_id: 'a' },
    { role: 'assistant', content: 'answer one' },
    { role: 'user', content: 'second question' },
    { role: 'assistant', content: null, tool_calls: [{ id: 'b', function: { name: 'get_workout' } }] },
    { role: 'tool', content: long, tool_call_id: 'b' },
  ];
  it('cuts tool results from earlier questions only', () => {
    const { messages, trimmedChars } = trimHistory(msgs);
    expect(messages).toHaveLength(msgs.length);
    expect(messages[2]!.content!.length).toBe(TRIM_TOOL_RESULT_CHARS + TRIM_NOTE.length);
    expect(messages[6]!.content).toBe(long);
    expect(trimmedChars).toBe(5_000 - TRIM_TOOL_RESULT_CHARS);
  });
  it('leaves short results and a single question alone', () => {
    expect(trimHistory(msgs.slice(4)).trimmedChars).toBe(0);
    expect(trimHistory([{ role: 'user', content: 'hi' }]).messages[0]!.content).toBe('hi');
  });
});

describe('toolCallNames', () => {
  it('collects names across deltas once', () => {
    expect(toolCallNames([{ tool_calls: [{ function: { name: 'get_profile' } }] }, { tool_calls: [{ function: { arguments: '{}' } }] }, { tool_calls: [{ function: { name: 'get_profile' } }] }])).toEqual(['get_profile']);
  });
});

describe('shouldEscalate', () => {
  const slots = [{ id: 'fallback', baseUrl: 'https://g', apiKey: 'k', model: 'm' }];
  const rows = [
    { id: 'chat-deep', slot: 'fallback' as const, model: 'gemini-4-hydrogen', uses: ['chat_deep'], tools: true, priority: 5, enabled: true, pool: 'gemini-hydrogen', tiers: ['owner'] },
  ];
  it('escalates a hard question when the tier has a deep row', () => {
    expect(shouldEscalate(ESCALATE_AT, rows, { tier: 'owner', slots })).toBe(true);
  });
  it('never escalates below the bar, without a score, or without a deep row for the tier', () => {
    expect(shouldEscalate(ESCALATE_AT - 0.01, rows, { tier: 'owner', slots })).toBe(false);
    expect(shouldEscalate(null, rows, { tier: 'owner', slots })).toBe(false);
    expect(shouldEscalate(0.99, rows, { tier: 'friend', slots })).toBe(false);
    expect(shouldEscalate(0.99, [{ ...rows[0]!, enabled: false }], { tier: 'owner', slots })).toBe(false);
  });
});
