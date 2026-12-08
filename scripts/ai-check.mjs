#!/usr/bin/env node
/**
 * Owner AI checks from a terminal, no browser (docs/decisions/AI-MODELS.md).
 *
 *   node scripts/ai-check.mjs providers        every model row + Decision 1, one live call each
 *   node scripts/ai-check.mjs pools            today's use of each shared pool
 *   node scripts/ai-check.mjs trace [days]     per-call telemetry by day and model
 *   node scripts/ai-check.mjs ask "question" [--deep]   one Ask step as the owner
 *   node scripts/ai-check.mjs suite [--deep]   ASK_SUITE below: tool picks vs expected tools
 *   node scripts/ai-check.mjs evals [days]     stored eval runs (docs/decisions/AI-EVALS.md)
 *   node scripts/ai-check.mjs eval <run id>    one run: case flips, then failures with answers
 *   node scripts/ai-check.mjs baseline <run id>  hold later runs of its suite and model to it
 *   node scripts/ai-check.mjs candidates [days]  owner Ask turns that look wrong (new cases)
 *
 * Auth: the service role key, read through the logged-in Supabase CLI and
 * sent only to our own ai-usage function (`x-incline-admin`). Never printed.
 * Calls take from the shared pools like real use and are traced as 'probe'.
 */
import { spawnSync } from 'node:child_process';

const REF = process.env.SUPABASE_PROJECT_REF ?? 'hgzihfjzfwdemjaeledc';
const BASE = `https://${REF}.supabase.co/functions/v1/ai-usage`;

/** Questions with the tools a good answer needs (any one of `need` counts). */
const ASK_SUITE = [
  { q: 'What did I bench last week?', need: ['list_workouts', 'get_exercise_history', 'get_workout'] },
  { q: 'Am I doing enough chest volume?', need: ['get_training_summary'] },
  { q: 'Which lifts have stalled and what should I change?', need: ['get_progression_review'] },
  { q: 'What are my PRs?', need: ['get_personal_records'] },
  { q: 'Show my routines', need: ['list_routines'] },
  { q: 'Swap barbell squats for leg press in my leg day', need: ['list_routines', 'list_programs', 'get_routine', 'search_exercises', 'propose_routine_change'] },
  { q: 'How did I sleep and should I train hard today?', need: ['get_readiness'] },
  { q: 'Remember that my left shoulder is sore', need: ['remember'] },
  { q: 'How do I import my workouts from Hevy?', need: ['get_help'] },
  { q: 'Where do I switch from kg to lb?', need: ['get_help'] },
  { q: 'Can I use Incline from Claude?', need: ['get_help'] },
  { q: "What's new in the app?", need: ['get_changelog'] },
  { q: 'What is RPE?', need: [] },
  { q: 'Thanks!', need: [] },
];

function keys() {
  const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const r = spawnSync(npx, ['supabase', 'projects', 'api-keys', '--project-ref', REF, '-o', 'json'], { encoding: 'utf8', shell: process.platform === 'win32' });
  if (r.status !== 0) throw new Error('supabase CLI failed (run `npx supabase login`)');
  const list = JSON.parse(r.stdout.slice(r.stdout.indexOf('[')));
  const service = list.find((k) => k.name === 'service_role')?.api_key;
  const anon = list.find((k) => k.name === 'anon')?.api_key;
  if (!service || !anon) throw new Error('service_role / anon key not listed');
  return { service, anon };
}

let auth;
async function call(path, init = {}) {
  auth ??= keys();
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { 'x-incline-admin': auth.service, apikey: auth.anon, 'Content-Type': 'application/json' },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok && !body.error) body.error = `HTTP ${res.status}`;
  return body;
}

const ask = (question, deep) => call('/admin/ask-probe', { method: 'POST', body: JSON.stringify({ question, deep }) });

const [cmd = 'providers', ...rest] = process.argv.slice(2);
const deep = rest.includes('--deep');

if (cmd === 'providers') {
  const r = await call('/admin/providers');
  for (const p of r.providers ?? []) {
    console.log(`${p.ok ? 'OK  ' : 'FAIL'} ${String(p.slot).padEnd(16)} ${String(p.model).padEnd(28)} ${String(p.latency_ms).padStart(6)}ms ${p.tool_call ? 'tools' : ''} ${p.usage ? 'usage' : ''} ${p.ok ? '' : String(p.error ?? p.status).replace(/\s+/g, ' ').slice(0, 220)}`);
  }
  if (r.error) console.log('error', r.error);
} else if (cmd === 'pools') {
  console.log(JSON.stringify(await call('/admin/pools'), null, 1));
} else if (cmd === 'trace') {
  const r = await call(`/admin/trace?days=${Number(rest[0]) || 7}`);
  console.table((r.rows ?? []).map((x) => ({ day: x.day, surface: x.surface, meter: x.meter, model: x.model, calls: x.calls, ok: x.ok_calls, in: x.avg_input, out: x.avg_output, cached: x.cached_share?.toFixed?.(2), sent: x.avg_tools_sent?.toFixed?.(1), kept: x.avg_tools_kept?.toFixed?.(1), no_tool: x.picked_no_tool, p50: x.p50_latency_ms, trimmed: x.trimmed_chars })));
} else if (cmd === 'ask') {
  const q = rest.filter((x) => x !== '--deep').join(' ');
  console.log(JSON.stringify(await ask(q, deep), null, 1));
} else if (cmd === 'suite') {
  let good = 0;
  let kept = 0;
  let sent = 0;
  for (const c of ASK_SUITE) {
    const r = await ask(c.q, deep);
    const keptNames = r.decision?.kept_names ?? null;
    const called = (r.tool_calls ?? []).map((t) => t.name);
    // Pass: Decision kept at least one needed tool (or picking was off), and the model called one when one is needed.
    const pickOk = !c.need.length || !keptNames || c.need.some((n) => keptNames.includes(n));
    const callOk = !c.need.length ? true : c.need.some((n) => called.includes(n));
    if (pickOk && callOk) good++;
    if (r.decision) {
      kept += r.decision.kept;
      sent += r.decision.sent;
    }
    console.log(`${pickOk && callOk ? 'PASS' : 'FAIL'} ${c.q.padEnd(52)} ${String(r.row ?? r.error).padEnd(14)} kept ${keptNames ? keptNames.length : 'all'} called [${called.join(', ')}] ${r.latency_ms ?? ''}ms`);
  }
  console.log(`\n${good}/${ASK_SUITE.length} passed; Decision kept ${sent ? ((kept / sent) * 100).toFixed(0) : '-'}% of tools sent`);
} else if (cmd === 'evals') {
  const r = await call(`/admin/eval-runs?days=${Number(rest[0]) || 90}`);
  if (r.error) console.log('error', r.error);
  console.table(
    (r.runs ?? []).map((x) => ({
      when: String(x.created_at).slice(0, 16).replace('T', ' '),
      id: String(x.id).slice(0, 8),
      suite: x.suite,
      model: x.model,
      prompt: x.prompt_version,
      score: `${x.passed}/${x.cases * x.trials}`,
      pass: `${Math.round(x.pass_rate * 100)}%`,
      'pass^k': x.pass_k ? Object.values(x.pass_k).filter((v) => v !== null).map((v) => Number(v).toFixed(2)).join(' ') : '',
      grounded: x.grounded_share == null ? '' : Number(x.grounded_share).toFixed(2),
      base: x.is_baseline ? '★' : '',
      note: (x.note ?? '').slice(0, 30),
    })),
  );
} else if (cmd === 'eval' || cmd === 'baseline') {
  let id = rest[0] ?? '';
  if (id.length < 36) {
    const runs = (await call('/admin/eval-runs?days=3650')).runs ?? [];
    id = runs.find((x) => String(x.id).startsWith(id))?.id ?? id;
  }
  if (cmd === 'baseline') console.log(JSON.stringify(await call(`/admin/eval-runs/${id}/baseline`, { method: 'POST', body: '{}' })));
  else {
    const r = await call(`/admin/eval-runs/${id}`);
    if (r.error) console.log('error', r.error);
    else {
      const run = r.run;
      console.log(`${run.suite} ${run.model} ${run.prompt_version} ${run.passed}/${run.cases * run.trials} vs ${r.against ? `${r.against.is_baseline ? 'baseline' : 'last run'} ${Math.round(r.against.pass_rate * 100)}%` : 'nothing'}`);
      for (const f of r.flips ?? []) if (f.change !== 'same' && (r.against || f.change !== 'new')) console.log(`  ${f.change.padEnd(9)} ${f.case_id} ${f.before ?? '-'} → ${f.after}`);
      for (const x of r.results ?? []) if (!x.ok) console.log(`
✗ ${x.case_id}#${x.trial} ${x.failure}: ${x.detail ?? ''}
  calls: ${(x.calls ?? []).map((c) => c.name + (c.error ? '(refused)' : '')).join(', ')}
  answer: ${(x.answer ?? '').replace(/\s+/g, ' ').slice(0, 300)}`);
    }
  }
} else if (cmd === 'candidates') {
  const r = await call(`/admin/eval-candidates?days=${Number(rest[0]) || 14}`);
  if (r.error) console.log('error', r.error);
  for (const x of r.rows ?? []) console.log(`${String(x.created_at).slice(0, 16)} ${x.signal.padEnd(9)} ${String(x.question ?? '').replace(/\s+/g, ' ').slice(0, 90)}  [${(x.tools_called ?? []).join(', ')}]`);
} else {
  console.log('usage: providers | pools | trace [days] | ask "question" [--deep] | suite [--deep] | evals [days] | eval <id> | baseline <id> | candidates [days]');
}
