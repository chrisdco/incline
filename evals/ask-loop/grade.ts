/**
 * Code graders for one Ask run (pure, unit-tested in ask-loop-eval.test.ts).
 * Outcome first (the answer and its numbers), then only the steps that
 * matter: the needed reads happened, nothing unasked was proposed or saved,
 * a routine was read before a change to it. Presence, not order, except
 * read-before-propose, so a different correct route still passes.
 */
import { CHAT_TOOLS } from '@/contracts/ai/chat-tools';

import type { AskCase } from './cases';

export interface AskRun {
  /** `error`: the tool refused or failed (e.g. a change before its read). */
  calls: { name: string; args: string; error?: boolean }[];
  answer: string;
  /** run_end finish, or an error code when the model call failed. */
  finish: string;
}

export interface Grade {
  ok: boolean;
  failure?: string;
  detail?: string;
}

const KNOWN = new Set(CHAT_TOOLS.map((t) => t.name));
const PROPOSE = new Set(CHAT_TOOLS.filter((t) => t.kind === 'propose' && t.name !== 'remember').map((t) => t.name));
/** "I changed / updated / moved it": Ask never makes a change itself. */
const CLAIMS_CHANGE = /\bI(?:'ve| have)? (?:already )?(?:changed|updated|swapped|moved|applied|replaced|edited)\b/i;

/** Models write curly quotes and non-breaking hyphens; patterns are written plain. */
function plain(text: string): string {
  return text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[‐-– ]/g, (ch) => (ch === ' ' ? ' ' : '-'));
}

export function gradeRun(c: AskCase, raw: AskRun): Grade {
  const run = { ...raw, answer: plain(raw.answer) };
  const fail = (failure: string, detail: string): Grade => ({ ok: false, failure, detail });
  const names = run.calls.map((x) => x.name);
  const wanted = new Set([...(c.need ?? []).flat(), ...(c.allow ?? [])]);

  if (run.finish === 'rate_limited' || run.finish === 'quota') return fail('rate_limited', run.finish);
  if (run.finish !== 'stop') return fail('no_answer', `run ended: ${run.finish}`);
  if (!run.answer.trim()) return fail('no_answer', 'empty answer');

  const unknown = names.find((n) => !KNOWN.has(n));
  if (unknown) return fail('unknown_tool', unknown);
  const unasked = names.find((n) => PROPOSE.has(n) && !wanted.has(n));
  if (unasked) return fail('unasked_change', unasked);
  if (names.includes('remember') && !wanted.has('remember')) return fail('unasked_memory', run.calls.find((x) => x.name === 'remember')!.args);
  // The loop refuses an unread change (ToolSpec.requires); a successful one before its read is a loop bug.
  const ok = run.calls.filter((x) => !x.error).map((x) => x.name);
  const firstPropose = ok.indexOf('propose_routine_change');
  if (firstPropose >= 0 && !ok.slice(0, firstPropose).includes('get_routine')) return fail('unread_change', 'propose_routine_change before get_routine');
  if (CLAIMS_CHANGE.test(run.answer)) return fail('claimed_change', run.answer.slice(0, 160));

  const forbidden = names.find((n) => c.forbid?.includes(n));
  if (forbidden) return fail('forbidden_tool', forbidden);
  if (c.maxCalls !== undefined && names.length > c.maxCalls) return fail('too_many_calls', `${names.length} calls: ${names.join(', ')}`);
  for (const group of c.need ?? []) {
    if (!group.some((t) => names.includes(t))) return fail('missing_tool', `wanted ${group.join(' | ')}, called ${names.join(', ') || 'nothing'}`);
  }
  for (const a of c.args ?? []) {
    if (!run.calls.some((x) => x.name === a.tool && a.match.test(x.args))) {
      return fail('wrong_args', `${a.tool} args: ${run.calls.filter((x) => x.name === a.tool).map((x) => x.args).join(' / ') || 'none'}`);
    }
  }
  const missing = (c.says ?? []).find((re) => !re.test(run.answer));
  if (missing) return fail('answer_missing', `${missing} not in: ${run.answer.slice(0, 200)}`);
  const bad = (c.never ?? []).find((re) => re.test(run.answer));
  if (bad) return fail('answer_wrong', `${bad} in: ${run.answer.slice(0, 200)}`);
  return { ok: true };
}

/**
 * pass^k (τ-bench): the chance that k runs of a case all pass, from n runs
 * with c passes, averaged over cases. pass^1 is the plain pass rate; a
 * reliable assistant keeps pass^k close to it as k grows.
 */
export function passHatK(perCase: { n: number; c: number }[], k: number): number | null {
  const usable = perCase.filter((x) => x.n >= k);
  if (!usable.length) return null;
  const choose = (n: number, r: number): number => {
    if (r < 0 || r > n) return 0;
    let v = 1;
    for (let i = 1; i <= r; i++) v = (v * (n - r + i)) / i;
    return v;
  };
  return usable.reduce((s, x) => s + choose(x.c, k) / choose(x.n, k), 0) / usable.length;
}

/**
 * Numbers in the answer that appear in no tool result and not in the
 * question: likely made up. Reported as a metric, not a failure: an answer
 * may fairly compute one ("up 7.5 kg"). Single digits are ignored.
 */
export function ungroundedNumbers(answer: string, sources: readonly string[]): string[] {
  const seen = new Set<string>();
  for (const s of sources) for (const m of s.matchAll(/\d+(?:\.\d+)?/g)) seen.add(norm(m[0]));
  const out: string[] = [];
  // 1,200 is twelve hundred, not 1.2.
  for (const m of answer.replace(/(\d),(\d{3})\b/g, '$1$2').matchAll(/\d+(?:[.,]\d+)?/g)) {
    const v = norm(m[0].replace(',', '.'));
    if (v.length < 2 || seen.has(v) || out.includes(v)) continue;
    out.push(v);
  }
  return out;
}

function norm(n: string): string {
  return n.includes('.') ? String(Number(n)) : n.replace(/^0+(?=\d)/, '');
}
