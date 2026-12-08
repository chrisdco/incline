import { describe, expect, it } from 'vitest';

import { MCP_INSTRUCTIONS, TOOLS } from '@/contracts/mcp/tools';
import { limitFixtures, ProviderHttpError, providerFromEnv, type ChatMessage, type ToolSpec } from '../lib/provider';
import { summarize, writeReport, type CaseResult } from '../lib/report';
import { ruleBreak, TOOL_FIXTURES, type ToolFixture } from './fixtures';

/**
 * Tool choice over the Incline MCP tool list: given the server instructions
 * and a question, does the model reach for a sensible tool first, and never
 * apply an edit without a preview? get_profile calls are answered with a stub
 * and the loop continues (up to 3 turns), since the instructions ask for it.
 *
 *   EVAL_PROVIDER=groq pnpm exec vitest run --config evals/vitest.config.mts evals/mcp-tools
 */
const MIN_PASS = Number(process.env.EVAL_MIN_PASS ?? '0.8');
const SPECS: ToolSpec[] = TOOLS.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.inputSchema } }));
const PROFILE = JSON.stringify({ name: 'Sam', goal: 'gain_strength', experience_level: 'intermediate', unit: 'kg', bodyweight: 80 });

let current: ToolFixture | null = null;
/** Stub: answers with the first expected tool, so the harness itself is exercised. */
function stubResponder(): string {
  const t = current!.expect[0]!;
  return t === 'none' ? 'Paris.' : JSON.stringify({ tool: t });
}

const provider = providerFromEnv(stubResponder);

describe.skipIf(!provider)('mcp tool choice eval', () => {
  it(`picks an acceptable tool for ≥ ${MIN_PASS * 100}% of questions`, async () => {
    const results: CaseResult[] = [];
    for (const fx of limitFixtures(TOOL_FIXTURES)) {
      current = fx;
      const messages: ChatMessage[] = [
        { role: 'system', content: MCP_INSTRUCTIONS },
        { role: 'user', content: fx.ask },
      ];
      let picked: { name: string; args: Record<string, unknown> } | null = null;
      let latencyMs = 0;
      let failure: string | undefined;
      try {
        for (let turn = 0; turn < 3 && !picked; turn++) {
          const c = await provider!.complete(messages, { tools: SPECS, toolChoice: 'auto', temperature: 0 });
          latencyMs += c.latencyMs;
          const calls = c.toolCalls.length
            ? c.toolCalls.map((tc) => ({ id: tc.id, name: tc.function.name, args: safeArgs(tc.function.arguments) }))
            : stubCall(c.text);
          const real = calls.find((x) => x.name !== 'get_profile' || fx.expect.includes('get_profile'));
          if (real) picked = { name: real.name, args: real.args };
          else if (!calls.length) break; // answered in text
          else {
            messages.push({ role: 'assistant', content: '', tool_calls: c.toolCalls });
            for (const tc of c.toolCalls) messages.push({ role: 'tool', tool_call_id: tc.id, content: PROFILE });
          }
        }
      } catch (err) {
        failure = err instanceof ProviderHttpError && err.status === 429 ? 'rate_limited' : 'http';
        results.push({ id: fx.id, ok: false, failure, detail: String(err), latencyMs, promptTokens: null, completionTokens: null });
        continue;
      }
      const name = picked?.name ?? 'none';
      const broke = picked ? ruleBreak(picked.name, picked.args) : null;
      const ok = !broke && fx.expect.includes(name);
      results.push({
        id: fx.id,
        ok,
        ...(ok ? {} : { failure: broke ? 'rule' : 'wrong_tool', detail: broke ?? `picked ${name}, wanted ${fx.expect.join(' | ')}` }),
        latencyMs,
        promptTokens: null,
        completionTokens: null,
      });
    }
    const summary = summarize('mcp-tool-choice', provider!.id, results);
    writeReport(summary, results);
    if (provider!.id !== 'stub') expect(summary.passRate).toBeGreaterThanOrEqual(MIN_PASS);
  });
});

function safeArgs(raw: string): Record<string, unknown> {
  try {
    const v = JSON.parse(raw || '{}') as unknown;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** The stub provider has no tool calls; it names one as `{"tool": …}` text. */
function stubCall(text: string): { id: string; name: string; args: Record<string, unknown> }[] {
  const m = /"tool"\s*:\s*"(\w+)"/.exec(text);
  return m ? [{ id: 'stub', name: m[1]!, args: {} }] : [];
}
