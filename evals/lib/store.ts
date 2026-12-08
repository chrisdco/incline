/**
 * Eval results to Supabase (docs/decisions/AI-EVALS.md, layer 1: store).
 * Runs go to the owner-only ai-usage function, like scripts/ai-check.mjs:
 * the service role key is read through the logged-in Supabase CLI and sent
 * only to our own function (`x-incline-admin`). It is never printed or kept.
 */
import { spawnSync } from 'node:child_process';

const REF = process.env.SUPABASE_PROJECT_REF ?? 'hgzihfjzfwdemjaeledc';
const BASE = `https://${REF}.supabase.co/functions/v1/ai-usage`;

let keys: { service: string; anon: string } | null = null;

function cliKeys(): { service: string; anon: string } {
  if (keys) return keys;
  const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const r = spawnSync(npx, ['supabase', 'projects', 'api-keys', '--project-ref', REF, '-o', 'json'], { encoding: 'utf8', shell: process.platform === 'win32' });
  if (r.status !== 0) throw new Error('supabase CLI failed (run `npx supabase login`)');
  const list = JSON.parse(r.stdout.slice(r.stdout.indexOf('['))) as { name: string; api_key: string }[];
  const service = list.find((k) => k.name === 'service_role')?.api_key;
  const anon = list.find((k) => k.name === 'anon')?.api_key;
  if (!service || !anon) throw new Error('service_role / anon key not listed');
  keys = { service, anon };
  return keys;
}

export async function adminCall<T = Record<string, unknown>>(path: string, body?: unknown): Promise<{ status: number; body: T }> {
  const k = cliKeys();
  const res = await fetch(`${BASE}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'x-incline-admin': k.service, apikey: k.anon, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, body: (await res.json().catch(() => ({}))) as T };
}

/** Short git commit of the working tree, or null outside git. */
export function gitSha(): string | null {
  const r = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' });
  if (r.status !== 0) return null;
  const dirty = spawnSync('git', ['status', '--porcelain', '--', 'src', 'evals'], { encoding: 'utf8' }).stdout.trim();
  return `${r.stdout.trim()}${dirty ? '+dirty' : ''}`;
}

export interface EvalFlip {
  case_id: string;
  category: string;
  before: number | null;
  after: number;
  change: 'regressed' | 'fixed' | 'same' | 'new';
}

export interface StoredRun {
  ok: boolean;
  run_id?: string;
  /** What this run was compared with: the baseline for its suite, surface and model, else the last run. */
  against?: { run_id: string; baseline: boolean; pass_rate: number; created_at: string } | null;
  flips?: EvalFlip[];
  error?: string;
}
