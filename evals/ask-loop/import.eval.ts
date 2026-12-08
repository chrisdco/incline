import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { adminCall, type StoredRun } from '../lib/store';
import { ASK_CASES } from './cases';
import { gradeRun, type AskRun } from './grade';

/**
 * Stores a local ask-loop report (evals/results/*.json) that ran without
 * EVAL_UPLOAD, regraded with today's graders so it compares with new runs.
 *
 *   EVAL_IMPORT=evals/results/ask-loop-….json EVAL_PROMPT=chat-4 EVAL_NOTE="…" \
 *     pnpm exec vitest run --config evals/vitest.config.mts import
 */
const FILE = process.env.EVAL_IMPORT?.trim();

interface Report {
  summary: { provider: string; latencyP50Ms: number; latencyP95Ms: number; avgPromptTokens: number | null; avgCompletionTokens: number | null };
  promptVersion?: string;
  casesHash?: string;
  surface?: string;
  trials?: number;
  results: { id: string; trial?: number; category: string; latencyMs: number; trace: AskRun & { steps: number; inputTokens: number | null; outputTokens: number | null } }[];
}

describe.skipIf(!FILE)('import an eval report', () => {
  it('stores it', async () => {
    const r = JSON.parse(readFileSync(FILE!, 'utf8')) as Report;
    const rows = r.results.map((x) => {
      const c = ASK_CASES.find((k) => k.id === x.id)!;
      const g = gradeRun(c, x.trace);
      return {
        case_id: x.id,
        category: x.category,
        trial: x.trial ?? 0,
        ok: g.ok,
        failure: g.failure ?? null,
        detail: g.detail?.slice(0, 500) ?? null,
        calls: x.trace.calls,
        answer: x.trace.answer.slice(0, 2000),
        steps: x.trace.steps,
        input_tokens: x.trace.inputTokens,
        output_tokens: x.trace.outputTokens,
        latency_ms: Math.round(x.latencyMs),
        ungrounded: [] as string[],
      };
    });
    const passed = rows.filter((x) => x.ok).length;
    const byCategory: Record<string, string> = {};
    for (const cat of new Set(rows.map((x) => x.category))) {
      const rs = rows.filter((x) => x.category === cat);
      byCategory[cat] = `${rs.filter((x) => x.ok).length}/${rs.length}`;
    }
    const failures: Record<string, number> = {};
    for (const x of rows) if (x.failure) failures[x.failure] = (failures[x.failure] ?? 0) + 1;
    const provider = r.summary.provider;
    const stored = await adminCall<StoredRun>('/admin/eval-runs', {
      run: {
        suite: r.surface === 'web' ? 'ask-loop-web' : 'ask-loop',
        surface: r.surface ?? 'app',
        model: provider.split(':').slice(1).join(':').replace(/@.*$/, ''),
        provider,
        prompt_version: r.promptVersion ?? process.env.EVAL_PROMPT ?? null,
        git_sha: null,
        cases_hash: r.casesHash ?? null,
        trials: r.trials ?? 1,
        pass_rate: passed / rows.length,
        by_category: byCategory,
        failures,
        avg_input_tokens: r.summary.avgPromptTokens,
        avg_output_tokens: r.summary.avgCompletionTokens,
        avg_tool_calls: rows.reduce((s, x) => s + x.calls.length, 0) / rows.length,
        p50_latency_ms: r.summary.latencyP50Ms,
        p95_latency_ms: r.summary.latencyP95Ms,
        // Imported runs have no tool results kept, so grounding can't be checked.
        grounded_share: null,
        note: `imported${process.env.EVAL_NOTE ? ` · ${process.env.EVAL_NOTE}` : ''}`.slice(0, 300),
      },
      results: rows,
    });
    console.log(`[import] ${FILE}: ${passed}/${rows.length} → ${stored.status} ${stored.body.run_id ?? stored.body.error ?? ''}`);
    expect(stored.status).toBe(200);
  });
});
