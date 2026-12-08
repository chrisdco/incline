import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { getEvalCandidates, getEvalRun, getEvalRuns, setEvalBaselineAction, type EvalRunDetail, type EvalRunRow } from "@/lib/usage-actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "AI evals", robots: { index: false } };

/**
 * Owner view of the eval data (docs/decisions/AI-EVALS.md): the latest score
 * per suite and model, one run's flips and failures with their answers, and
 * the owner's own Ask turns that look wrong (new cases). Runs come from
 * `EVAL_UPLOAD=1` on the eval runner; the test account is synthetic.
 */
const th = "py-1.5 pr-3 text-left text-xs font-medium text-zinc-500";
const td = "py-1.5 pr-3 tabular-nums";
const pct = (v: number | null | undefined) => (v == null ? "—" : `${Math.round(v * 100)}%`);
const when = (iso: string) => iso.slice(5, 16).replace("T", " ");

function Section({ title, children, note }: { title: string; children: React.ReactNode; note?: string }) {
  return (
    <section className="rounded-2xl border border-hairline p-4">
      <h2 className="text-sm font-semibold">{title}</h2>
      {note ? <p className="mt-0.5 text-xs text-zinc-500">{note}</p> : null}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-hairline p-4">
      <p className="text-xs text-zinc-500">{label}</p>
      <p className="mt-1 text-2xl font-extrabold tracking-tight tabular-nums">{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-zinc-500">{hint}</p> : null}
    </div>
  );
}

/** pass^k values as "1.00 · 0.83 · 0.75" (k = 1, 2, 3). */
function passK(run: EvalRunRow): string {
  const vals = Object.values(run.pass_k ?? {}).filter((v): v is number => typeof v === "number");
  return vals.length > 1 ? vals.map((v) => v.toFixed(2)).join(" · ") : "—";
}

/** Latest run per suite, surface and model, with its baseline's score beside it. */
function scoreboard(runs: EvalRunRow[]): { latest: EvalRunRow; baseline: EvalRunRow | null }[] {
  const groups = new Map<string, EvalRunRow[]>();
  for (const r of runs) {
    const key = `${r.suite}|${r.surface}|${r.model}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.values()].map((g) => ({ latest: g[0]!, baseline: g.find((r) => r.is_baseline) ?? null }));
}

function RunView({ detail }: { detail: EvalRunDetail }) {
  const { run, against, flips, results } = detail;
  const failed = results.filter((r) => !r.ok);
  const moved = flips.filter((f) => f.change === "regressed" || f.change === "fixed");
  const ungrounded = results.filter((r) => r.ungrounded?.length);
  return (
    <Section
      title={`${run.suite} · ${run.model} · ${run.prompt_version ?? "?"}`}
      note={`${when(run.created_at)}${run.git_sha ? ` · ${run.git_sha}` : ""}${run.note ? ` · ${run.note}` : ""}`}
    >
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Passed" value={`${run.passed}/${run.cases * run.trials}`} hint={against ? `${against.is_baseline ? "Baseline" : "Last run"}: ${pct(against.pass_rate)}` : "Nothing to compare with yet"} />
        <Stat label="Reliability (pass^k)" value={passK(run)} hint={`${run.trials} trial${run.trials > 1 ? "s" : ""} per case`} />
        <Stat label="Answers with only real numbers" value={pct(run.grounded_share)} hint="Numbers found in a tool result" />
        <Stat label="Tokens per question" value={run.avg_input_tokens == null ? "—" : `${run.avg_input_tokens} in`} hint={`${run.avg_tool_calls?.toFixed(1) ?? "—"} tool calls · ${run.guard_hits ?? 0} refused`} />
      </div>

      {run.by_category ? (
        <p className="mt-3 text-xs text-zinc-500">
          {Object.entries(run.by_category)
            .map(([k, v]) => `${k.replace("_", " ")} ${v}`)
            .join(" · ")}
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {run.is_baseline ? (
          <p className="text-sm text-zinc-500">This is the baseline later runs of this suite and model are held to.</p>
        ) : (
          <form action={setEvalBaselineAction.bind(null, run.id)}>
            <button
              type="submit"
              className="rounded-lg border border-hairline px-3 py-1.5 text-sm font-medium hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600"
            >
              Make this the baseline
            </button>
          </form>
        )}
      </div>

      {moved.length ? (
        <div className="mt-4">
          <h3 className="text-xs font-medium text-zinc-500">Changed since {against?.is_baseline ? "the baseline" : "the last run"}</h3>
          <ul className="mt-1 text-sm">
            {moved.map((f) => (
              <li key={f.case_id} className={f.change === "regressed" ? "text-danger-text" : "text-success-text"}>
                {f.change === "regressed" ? "↓ Worse" : "↑ Better"}: {f.case_id}{" "}
                <span className="text-zinc-500">
                  ({pct(f.before)} → {pct(f.after)})
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="mt-4">
        <h3 className="text-xs font-medium text-zinc-500">{failed.length ? `Failures (${failed.length})` : "No failures"}</h3>
        <ul className="mt-1 divide-y divide-hairline">
          {failed.map((r) => (
            <li key={`${r.case_id}-${r.trial}`} className="py-2">
              <details>
                <summary className="cursor-pointer text-sm">
                  <span className="font-medium">{r.case_id}</span>
                  {run.trials > 1 ? <span className="text-zinc-500"> #{r.trial + 1}</span> : null}
                  <span className="text-zinc-500"> · {r.failure?.replace(/_/g, " ")}</span>
                </summary>
                <div className="mt-2 flex flex-col gap-1 text-xs text-zinc-500">
                  {r.detail ? <p className="break-words">{r.detail}</p> : null}
                  <p>
                    Tools: {(r.calls ?? []).map((c) => `${c.name}${c.error ? " (refused)" : ""}`).join(", ") || "none"}
                    {r.kept ? ` · Decision kept ${r.kept.length}` : ""}
                  </p>
                  <p className="whitespace-pre-wrap break-words text-fg">{r.answer || "(no answer)"}</p>
                </div>
              </details>
            </li>
          ))}
        </ul>
      </div>

      {ungrounded.length ? (
        <p className="mt-3 text-xs text-zinc-500">
          Numbers no tool returned: {ungrounded.map((r) => `${r.case_id} (${r.ungrounded!.join(", ")})`).join(" · ")}
        </p>
      ) : null}
    </Section>
  );
}

export default async function AdminEvalsPage({ searchParams }: { searchParams: Promise<{ run?: string }> }) {
  const { run: runId } = await searchParams;
  const runs = await getEvalRuns(365);
  if (runs === "forbidden") notFound();
  if (!runs) return <p className="text-sm text-zinc-500">Couldn&apos;t load evals. Reload to try again.</p>;
  const board = scoreboard(runs);
  const selected = runId ?? board[0]?.latest.id;
  const [detail, candidates] = await Promise.all([selected ? getEvalRun(selected) : Promise.resolve(null), getEvalCandidates(14)]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">AI evals</h1>
          <p className="mt-1 text-sm text-zinc-500">Ask scored on a fixed test account, case by case. A model or prompt change ships only if it holds its baseline.</p>
        </div>
        <Link href="/admin/usage" className="text-sm font-medium text-zinc-500 hover:underline focus-visible:ring-2 focus-visible:ring-teal-600">
          AI usage
        </Link>
      </div>

      <Section title="Scoreboard" note="Latest run of each suite and model. ★ = the baseline is this run.">
        {board.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <th className={th}>Suite</th>
                  <th className={th}>Model</th>
                  <th className={th}>Prompt</th>
                  <th className={th}>Passed</th>
                  <th className={th}>Baseline</th>
                  <th className={th}>pass^k</th>
                  <th className={th}>Real numbers</th>
                  <th className={th}>When</th>
                </tr>
              </thead>
              <tbody>
                {board.map(({ latest: r, baseline }) => (
                  <tr key={r.id} className="border-t border-hairline">
                    <td className={td}>
                      <Link href={`/admin/evals?run=${r.id}`} className="font-medium hover:underline focus-visible:ring-2 focus-visible:ring-teal-600">
                        {r.suite}
                      </Link>
                    </td>
                    <td className={`${td} break-all`}>{r.model}</td>
                    <td className={td}>{r.prompt_version ?? "—"}</td>
                    <td className={td}>
                      {r.passed}/{r.cases * r.trials} <span className="text-zinc-500">{pct(r.pass_rate)}</span>
                    </td>
                    <td className={td}>{baseline ? (baseline.id === r.id ? "★" : pct(baseline.pass_rate)) : "—"}</td>
                    <td className={td}>{passK(r)}</td>
                    <td className={td}>{pct(r.grounded_share)}</td>
                    <td className={`${td} text-zinc-500`}>{when(r.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-zinc-500">No runs stored yet. Run an eval with EVAL_UPLOAD=1 (evals/README.md).</p>
        )}
      </Section>

      {detail ? <RunView detail={detail} /> : null}

      <Section title="All runs" note="Newest first. Pick one to see its failures.">
        <ul className="divide-y divide-hairline text-sm">
          {runs.slice(0, 40).map((r) => (
            <li key={r.id} className="flex flex-wrap items-baseline gap-x-3 py-1.5">
              <Link href={`/admin/evals?run=${r.id}`} aria-current={r.id === selected ? "page" : undefined} className="font-medium hover:underline focus-visible:ring-2 focus-visible:ring-teal-600">
                {r.suite} · {r.model}
              </Link>
              <span className="tabular-nums">
                {r.passed}/{r.cases * r.trials}
              </span>
              <span className="text-xs text-zinc-500">
                {r.prompt_version ?? "—"} · {when(r.created_at)}
                {r.is_baseline ? " · ★" : ""}
                {r.note ? ` · ${r.note}` : ""}
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <Section
        title="From real use"
        note="Your own Ask turns (and ai-check probes) that failed, answered with no tool after Decision dropped some, or went to the stronger model. Read them; add a case to evals/ask-loop/cases.ts when one went wrong."
      >
        {candidates?.length ? (
          <ul className="divide-y divide-hairline text-sm">
            {candidates.map((c) => (
              <li key={`${c.created_at}-${c.question}`} className="py-2">
                <p>
                  <span className="text-xs text-zinc-500">
                    {when(c.created_at)} · {c.signal.replace("_", " ")} ·{" "}
                  </span>
                  {c.question ?? "(no question kept)"}
                </p>
                {c.answer ? <p className="mt-0.5 line-clamp-2 text-xs text-zinc-500">{c.answer}</p> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-zinc-500">Nothing in the last 14 days. Turns are kept only for accounts with trace detail on (the owner).</p>
        )}
      </Section>
    </div>
  );
}
