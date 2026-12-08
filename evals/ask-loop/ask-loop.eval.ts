import { describe, expect, it } from 'vitest';

import { createHash } from 'node:crypto';

import type { ChatEvent, ModelPort, ModelRequest } from '@/contracts/ai/chat';
import { CHAT_READ_TOOLS } from '@/contracts/ai/chat-tools';
import { buildChatSystem, CHAT_PROMPT_VERSION } from '@/contracts/ai/prompt';
import { runChatTurn } from '@/contracts/ai/runtime/loop';
import { createOpenAiCompatModel } from '@/contracts/ai/runtime/openai-compat';
import { providerConfigFromEnv } from '../lib/provider';
import { summarize, writeReport, type CaseResult } from '../lib/report';
import { adminCall, gitSha, type StoredRun } from '../lib/store';
import { ASK_CASES, forSurface, type AskCase, type AskSurface } from './cases';
import { gradeRun, passHatK, ungroundedNumbers, type AskRun } from './grade';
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
 *   EVAL_SURFACE=web    web Ask: read tools only, the web prompt, web expectations
 *   EVAL_UPLOAD=1       store the run in Supabase (needs `npx supabase login`)
 *                       and print case flips against the baseline / last run
 *   EVAL_GATE=1         with EVAL_UPLOAD: fail on any case that regressed
 *   EVAL_NOTE="…"       a note stored with the run (what changed)
 *   EVAL_DECISION=1     send only the tools Decision 1 keeps for each question,
 *                       as production does (owner endpoint; Decision's free pool)
 */
const MIN_PASS = Number(process.env.EVAL_MIN_PASS ?? '0.8');
const TRIALS = Math.max(1, Number(process.env.EVAL_TRIALS ?? '1'));
const ONLY = new Set((process.env.EVAL_ONLY ?? '').split(',').map((s) => s.trim()).filter(Boolean));
const CATEGORY = process.env.EVAL_CATEGORY?.trim();

const SURFACE: AskSurface = process.env.EVAL_SURFACE?.trim() === 'web' ? 'web' : 'app';
const SYSTEM = buildChatSystem({
  today: TODAY,
  unit: 'kg',
  goal: PROFILE.goal,
  experience: PROFILE.experience_level,
  ...(SURFACE === 'web' ? { surface: 'web' as const, canPropose: false, canRemember: false } : {}),
});
const WEB_TOOLS = new Set(CHAT_READ_TOOLS.map((t) => t.name));
const TOOLS = evalTools().filter((t) => SURFACE === 'app' || WEB_TOOLS.has(t.spec.name));
/** Cases and graders change together; the hash says which set a stored run used. */
const CASES_HASH = createHash('sha1')
  .update(JSON.stringify(ASK_CASES, (_k, v: unknown) => (v instanceof RegExp ? v.toString() : v)))
  .digest('hex')
  .slice(0, 10);

function selected(): AskCase[] {
  let list = ASK_CASES.map((c) => forSurface(c, SURFACE))
    .filter((c): c is AskCase => !!c)
    .filter((c) => (!ONLY.size || ONLY.has(c.id)) && (!CATEGORY || c.category === CATEGORY));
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

const DECISION = process.env.EVAL_DECISION === '1' && providerConfigFromEnv() !== 'stub';

/** Decision 1's pick for this question (null = it kept everything or was off). */
async function decisionPick(c: AskCase): Promise<string[] | null> {
  const messages = [{ role: 'system', content: SYSTEM }, ...(c.history ?? []), { role: 'user', content: c.ask }];
  const r = await adminCall<{ ok?: boolean; kept_names?: string[] | null }>('/admin/tool-pick', { messages, tools: TOOLS.map((t) => t.spec.name) });
  return r.status === 200 && r.body.ok && Array.isArray(r.body.kept_names) ? r.body.kept_names : null;
}

interface Trace extends AskRun {
  /** Tools Decision 1 kept (EVAL_DECISION), else null: all were sent. */
  kept: string[] | null;
  steps: number;
  inputTokens: number | null;
  outputTokens: number | null;
  /** Numbers in the answer found in no tool result or the question (grade.ts). */
  ungrounded: string[];
}

async function runCase(c: AskCase, runId: string): Promise<Trace> {
  const kept = DECISION ? await decisionPick(c) : null;
  const tools = kept ? TOOLS.filter((t) => kept.includes(t.spec.name)) : TOOLS;
  const calls: AskRun['calls'] = [];
  let answer = '';
  let finish = 'error';
  let steps = 0;
  let usage: { inputTokens?: number; outputTokens?: number } | undefined;
  const sources: string[] = [c.ask, ...(c.history ?? []).map((m) => (typeof m.content === 'string' ? m.content : ''))];
  for await (const ev of runChatTurn({ runId, model: model!, system: SYSTEM, history: c.history ?? [], user: c.ask, tools })) {
    if (ev.type === 'tool_call_end') calls.push({ name: ev.name, args: JSON.stringify(ev.args) });
    else if (ev.type === 'tool_result') {
      sources.push(JSON.stringify(ev.result));
      const call = [...calls].reverse().find((x) => x.name === ev.name && x.error === undefined);
      if (call) call.error = ev.isError;
    } else if (ev.type === 'text_delta') answer += ev.delta;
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
  const text = answer.trim();
  // Only answers that read data can be checked for made-up numbers.
  const ungrounded = calls.some((x) => !x.error) ? ungroundedNumbers(text, sources) : [];
  return { kept, calls, answer: text, finish, steps, inputTokens: usage?.inputTokens ?? null, outputTokens: usage?.outputTokens ?? null, ungrounded };
}

describe.skipIf(!model)('ask loop eval', () => {
  it(`answers ≥ ${MIN_PASS * 100}% of Ask cases well, end to end`, async () => {
    const results: (CaseResult & { trial: number; category: string; trace: Trace })[] = [];
    const cases = selected();
    for (let trial = 0; trial < TRIALS; trial++) {
      for (const c of cases) {
        current = c;
        setEvalUserText(SURFACE === 'app' ? c.ask : undefined);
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

    const dataRuns = results.filter((r) => r.trace.calls.some((x) => !x.error));
    const groundedShare = dataRuns.length ? dataRuns.filter((r) => r.trace.ungrounded.length === 0).length / dataRuns.length : null;
    const guardHits = results.reduce((s, r) => s + r.trace.calls.filter((x) => x.error).length, 0);
    const suite = `${SURFACE === 'web' ? 'ask-loop-web' : 'ask-loop'}${DECISION ? '+decision' : ''}`;
    // Decision misses: a needed tool it dropped (the model then couldn't call it).
    const decisionMisses = DECISION
      ? results.filter((r) => r.trace.kept && (cases.find((c) => c.id === r.id)?.need ?? []).some((g) => !g.some((t) => r.trace.kept!.includes(t)))).map((r) => r.id)
      : [];
    if (decisionMisses.length) console.log(`[ask-loop] Decision 1 dropped a needed tool for: ${decisionMisses.join(', ')}`);

    const summary = summarize(suite, model!.id, results);
    console.log('[ask-loop] by category:', byCategory, 'reliability:', reliability, `avg tool calls: ${avgCalls.toFixed(1)}`, `grounded: ${groundedShare?.toFixed(2) ?? '—'}`, `refused calls: ${guardHits}`);
    const extra = { decision: DECISION, decisionMisses, surface: SURFACE, promptVersion: CHAT_PROMPT_VERSION, casesHash: CASES_HASH, byCategory, reliability, avgToolCalls: avgCalls, groundedShare, guardHits, trials: TRIALS, system: SYSTEM };
    writeReport(summary, results, extra);

    let regressed: string[] = [];
    if (process.env.EVAL_UPLOAD === '1' && model!.id !== 'stub') {
      const stored = await adminCall<StoredRun>('/admin/eval-runs', {
        run: {
          suite,
          surface: SURFACE,
          model: model!.model,
          provider: model!.id,
          prompt_version: CHAT_PROMPT_VERSION,
          git_sha: gitSha(),
          cases_hash: CASES_HASH,
          trials: TRIALS,
          pass_rate: summary.passRate,
          pass_k: reliability,
          by_category: byCategory,
          failures: summary.failuresByStage,
          avg_input_tokens: summary.avgPromptTokens,
          avg_output_tokens: summary.avgCompletionTokens,
          avg_tool_calls: avgCalls,
          p50_latency_ms: summary.latencyP50Ms,
          p95_latency_ms: summary.latencyP95Ms,
          grounded_share: groundedShare,
          guard_hits: guardHits,
          note: [process.env.EVAL_NOTE, decisionMisses.length ? `decision dropped: ${decisionMisses.join(', ')}` : ''].filter(Boolean).join(' · ').slice(0, 300) || null,
        },
        results: results.map((r) => ({
          case_id: r.id,
          category: r.category,
          trial: r.trial,
          ok: r.ok,
          failure: r.failure ?? null,
          detail: r.detail?.slice(0, 500) ?? null,
          calls: r.trace.calls,
          kept: r.trace.kept,
          answer: r.trace.answer.slice(0, 2000),
          steps: r.trace.steps,
          input_tokens: r.trace.inputTokens,
          output_tokens: r.trace.outputTokens,
          latency_ms: Math.round(r.latencyMs),
          ungrounded: r.trace.ungrounded,
        })),
      });
      if (stored.status !== 200 || !stored.body.ok) console.log(`[ask-loop] upload failed: HTTP ${stored.status} ${stored.body.error ?? ''}`);
      else {
        const b = stored.body;
        const against = b.against ? `${b.against.baseline ? 'baseline' : 'last run'} ${(b.against.pass_rate * 100).toFixed(0)}%` : 'nothing yet';
        console.log(`[ask-loop] stored run ${b.run_id}; compared with ${against}`);
        for (const f of b.flips ?? []) if (f.change === 'regressed' || f.change === 'fixed') console.log(`[ask-loop]   ${f.change === 'regressed' ? '↓' : '↑'} ${f.case_id} ${f.before?.toFixed(2)} → ${f.after.toFixed(2)}`);
        regressed = (b.flips ?? []).filter((f) => f.change === 'regressed').map((f) => f.case_id);
      }
    }
    if (model!.id !== 'stub') {
      expect(summary.passRate).toBeGreaterThanOrEqual(MIN_PASS);
      if (process.env.EVAL_GATE === '1') expect(regressed, 'cases that regressed').toEqual([]);
    }
  });
});
