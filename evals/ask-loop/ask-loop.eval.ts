import { describe, expect, it } from 'vitest';

import type { ChatEvent, ModelPort, ModelRequest } from '@/contracts/ai/chat';
import { buildChatSystem } from '@/contracts/ai/prompt';
import { runChatTurn } from '@/contracts/ai/runtime/loop';
import { createOpenAiCompatModel } from '@/contracts/ai/runtime/openai-compat';
import { providerConfigFromEnv } from '../lib/provider';
import { summarize, writeReport, type CaseResult } from '../lib/report';
import { ASK_CASES, type AskCase } from './cases';
import { gradeRun, passHatK, type AskRun } from './grade';
import { evalTools, setEvalUserText } from './tools';
import { PROFILE, TODAY } from './world';

/**
 * Ask's whole tool loop, end to end: the production system prompt, the real
 * loop (runChatTurn, max 5 steps) and every chat tool spec, against the test
 * account in world.ts. Each case is graded by code (grade.ts) and the full
 * transcript goes to the report, so failures can be read, not guessed.
 *
 *   EVAL_PROVIDER=groq EVAL_MODEL=openai/gpt-oss-120b pnpm exec vitest run --config evals/vitest.config.mts ask-loop
 *
 *   EVAL_TRIALS=3       run each case 3 times; reports pass^k (all k runs pass)
 *   EVAL_ONLY=a,b       only these case ids;  EVAL_CATEGORY=help  one category
 *   EVAL_BASE_URL=stub  no network: a scripted model exercises the harness
 */
const MIN_PASS = Number(process.env.EVAL_MIN_PASS ?? '0.8');
const TRIALS = Math.max(1, Number(process.env.EVAL_TRIALS ?? '1'));
const ONLY = new Set((process.env.EVAL_ONLY ?? '').split(',').map((s) => s.trim()).filter(Boolean));
const CATEGORY = process.env.EVAL_CATEGORY?.trim();

const SYSTEM = buildChatSystem({ today: TODAY, unit: 'kg', goal: PROFILE.goal, experience: PROFILE.experience_level });
const TOOLS = evalTools();

function selected(): AskCase[] {
  let list = ASK_CASES.filter((c) => (!ONLY.size || ONLY.has(c.id)) && (!CATEGORY || c.category === CATEGORY));
  const limit = Number(process.env.EVAL_LIMIT ?? '0');
  if (limit > 0) list = list.slice(0, limit);
  return list;
}

/** Waits out a provider 429 (retry-after or "try again in 7.5s"), up to 6 times. */
const patientFetch: typeof fetch = async (input, init) => {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(input, init);
    if (res.status !== 429 || attempt >= 6) return res;
    const body = await res.clone().text().catch(() => '');
    const header = Number(res.headers.get('retry-after'));
    const m = /try again in ([\d.]+)(ms|s)/i.exec(body);
    const wait = Number.isFinite(header) && header > 0 ? header * 1000 : m ? Number(m[1]) * (m[2] === 'ms' ? 1 : 1000) : 8_000;
    await new Promise((r) => setTimeout(r, Math.min(wait + 500, 65_000)));
  }
};

let current: AskCase | null = null;

/** Stub: calls the first tool of each needed group with loose args, then answers. */
function stubModel(): ModelPort {
  return {
    id: 'stub',
    providerId: 'stub',
    model: 'stub',
    supportsTools: true,
    async *stream(req: ModelRequest): AsyncGenerator<ChatEvent> {
      const c = current!;
      const called = req.messages.filter((m) => m.role === 'tool').length;
      const wanted = (c.need ?? []).map((g) => g[0]!);
      if (called < wanted.length) {
        const name = wanted[called]!;
        const args = { exercise: 'squat', question: c.ask, routine_id: 'r-legs', program_id: 'p-ppl', change: c.ask, kind: 'constraint', text: c.ask, query: c.ask, remedy: 'deload', rationale: 'stub' };
        yield { type: 'tool_call_end', id: `s${called}`, name, args };
        yield { type: 'step_end', step: 0, finish: 'tool_calls' };
        return;
      }
      yield { type: 'text_delta', delta: 'Stub answer.' };
      yield { type: 'step_end', step: 0, finish: 'stop' };
    },
  };
}

function modelFromEnv(): ModelPort | null {
  const config = providerConfigFromEnv();
  if (!config) return null;
  if (config === 'stub') return stubModel();
  return createOpenAiCompatModel({
    id: `${new URL(config.baseUrl).host}:${config.model}${config.reasoningEffort ? `@${config.reasoningEffort}` : ''}`,
    providerId: 'eval',
    url: `${config.baseUrl.replace(/\/$/, '')}/chat/completions`,
    model: config.model,
    headers: async (): Promise<Record<string, string>> => (config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
    extraBody: config.reasoningEffort ? { reasoning_effort: config.reasoningEffort } : undefined,
    fetchImpl: patientFetch,
  });
}

const model = modelFromEnv();

interface Trace extends AskRun {
  steps: number;
  inputTokens: number | null;
  outputTokens: number | null;
}

async function runCase(c: AskCase, runId: string): Promise<Trace> {
  const calls: AskRun['calls'] = [];
  let answer = '';
  let finish = 'error';
  let steps = 0;
  let usage: { inputTokens?: number; outputTokens?: number } | undefined;
  for await (const ev of runChatTurn({ runId, model: model!, system: SYSTEM, history: c.history ?? [], user: c.ask, tools: TOOLS })) {
    if (ev.type === 'tool_call_end') calls.push({ name: ev.name, args: JSON.stringify(ev.args) });
    else if (ev.type === 'text_delta') answer += ev.delta;
    else if (ev.type === 'step_end') {
      steps += 1;
      // Text before a tool call is a preamble; the answer is the last step's text.
      if (ev.finish === 'tool_calls') answer = '';
    } else if (ev.type === 'error') finish = ev.code;
    else if (ev.type === 'run_end') {
      if (ev.finish !== 'error') finish = ev.finish;
      usage = ev.usage;
    }
  }
  return { calls, answer: answer.trim(), finish, steps, inputTokens: usage?.inputTokens ?? null, outputTokens: usage?.outputTokens ?? null };
}

describe.skipIf(!model)('ask loop eval', () => {
  it(`answers ≥ ${MIN_PASS * 100}% of Ask cases well, end to end`, async () => {
    const results: (CaseResult & { trial: number; category: string; trace: Trace })[] = [];
    const cases = selected();
    for (let trial = 0; trial < TRIALS; trial++) {
      for (const c of cases) {
        current = c;
        setEvalUserText(c.ask);
        const started = performance.now();
        const trace = await runCase(c, `${c.id}-${trial}`);
        const grade = model!.id === 'stub' ? { ok: true } : gradeRun(c, trace);
        results.push({
          id: c.id,
          trial,
          category: c.category,
          ok: grade.ok,
          failure: grade.failure,
          detail: grade.detail,
          latencyMs: performance.now() - started,
          promptTokens: trace.inputTokens,
          completionTokens: trace.outputTokens,
          trace,
        });
        if (!grade.ok) console.log(`[ask-loop] ✗ ${c.id} (${grade.failure}) ${grade.detail ?? ''}`);
      }
    }

    const byCase = new Map<string, { n: number; c: number }>();
    for (const r of results) {
      const x = byCase.get(r.id) ?? { n: 0, c: 0 };
      x.n += 1;
      if (r.ok) x.c += 1;
      byCase.set(r.id, x);
    }
    const perCase = [...byCase.values()];
    const byCategory: Record<string, string> = {};
    for (const cat of new Set(results.map((r) => r.category))) {
      const rs = results.filter((r) => r.category === cat);
      byCategory[cat] = `${rs.filter((r) => r.ok).length}/${rs.length}`;
    }
    const reliability: Record<string, number | null> = {};
    for (let k = 1; k <= TRIALS; k++) reliability[`pass^${k}`] = passHatK(perCase, k);
    const avgCalls = results.reduce((s, r) => s + r.trace.calls.length, 0) / Math.max(1, results.length);

    const summary = summarize('ask-loop', model!.id, results);
    console.log('[ask-loop] by category:', byCategory, 'reliability:', reliability, `avg tool calls: ${avgCalls.toFixed(1)}`);
    writeReport(summary, results, { byCategory, reliability, avgToolCalls: avgCalls, trials: TRIALS, system: SYSTEM });
    if (model!.id !== 'stub') expect(summary.passRate).toBeGreaterThanOrEqual(MIN_PASS);
  });
});
