import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import BoostControl from "@/components/boost-control";
import ProviderTest from "@/components/provider-test";
import UsageChart from "@/components/usage-chart";
import UsageRequests from "@/components/usage-requests";
import { getAdminUsage, getHelpMisses, getTraceSummary, type AdminDay } from "@/lib/usage-actions";
import { FLAG_COPY, formatUsd, meterOf, shortUserLabel } from "../../../../../src/contracts/ai/usage";
import { poolShare } from "../../../../../src/contracts/ai/routing";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "AI usage", robots: { index: false } };

const RANGES = [7, 14, 30, 90] as const;
const fmt = new Intl.NumberFormat();
const n = (v: unknown) => Number(v) || 0;

/** Every day in the window, zeros included, so gaps read as quiet days rather than missing data. */
function fillDays(rows: AdminDay[], days: number): AdminDay[] {
  const byDay = new Map(rows.map((r) => [r.day, r]));
  const out: AdminDay[] = [];
  const today = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i)).toISOString().slice(0, 10);
    const r = byDay.get(d);
    out.push({
      day: d,
      requests: n(r?.requests),
      runs: n(r?.runs),
      input_tokens: n(r?.input_tokens),
      output_tokens: n(r?.output_tokens),
      cost_micros: n(r?.cost_micros),
      errors: n(r?.errors),
      quota_hits: n(r?.quota_hits),
      auto_requests: n(r?.auto_requests),
      users: n(r?.users),
    });
  }
  return out;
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

function Section({ title, children, note }: { title: string; children: React.ReactNode; note?: string }) {
  return (
    <section className="rounded-2xl border border-hairline p-4">
      <h2 className="text-sm font-semibold">{title}</h2>
      {note ? <p className="mt-0.5 text-xs text-zinc-500">{note}</p> : null}
      <div className="mt-3">{children}</div>
    </section>
  );
}

const th = "py-1.5 pr-3 text-left text-xs font-medium text-zinc-500";
const td = "py-1.5 pr-3 tabular-nums";

/**
 * Owner/staff usage dashboard (docs/decisions/AI-USAGE.md). Counts, tokens,
 * estimated cost and status only: no message content exists to show.
 */
export default async function AdminUsagePage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const { days: raw } = await searchParams;
  const days = RANGES.includes(Number(raw) as (typeof RANGES)[number]) ? Number(raw) : 14;
  const [data, trace, misses] = await Promise.all([getAdminUsage(days), getTraceSummary(Math.min(days, 90)), getHelpMisses(Math.min(days, 90))]);
  if (data === "forbidden") notFound();
  if (!data) {
    return <p className="text-sm text-zinc-500">Couldn&apos;t load usage. Reload to try again.</p>;
  }

  const series = fillDays(data.by_day, days);
  const total = series.reduce(
    (a, d) => ({
      requests: a.requests + d.requests,
      runs: a.runs + d.runs,
      cost: a.cost + d.cost_micros,
      errors: a.errors + d.errors,
      auto: a.auto + d.auto_requests,
      quota: a.quota + d.quota_hits,
    }),
    { requests: 0, runs: 0, cost: 0, errors: 0, auto: 0, quota: 0 },
  );
  const people = data.by_user.length;
  const pct = (part: number) => (total.requests ? `${Math.round((part / total.requests) * 100)}%` : "0%");
  const nearToday = data.today
    .filter((t) => t.limit && t.used / t.limit >= 0.5)
    .sort((a, b) => b.used / (b.limit || 1) - a.used / (a.limit || 1))
    .slice(0, 20);
  const openRequests = data.requests.filter((r) => r.status === "pending").length;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">AI usage</h1>
          <p className="mt-1 text-sm text-zinc-500">
            Requests, tokens and estimated cost. Counts only: no messages are stored.{" "}
            <Link href="/admin/evals" className="font-medium hover:underline focus-visible:ring-2 focus-visible:ring-teal-600">
              Evals
            </Link>
            {", "}
            <Link href="/admin/people" className="font-medium hover:underline focus-visible:ring-2 focus-visible:ring-teal-600">
              People
            </Link>
          </p>
        </div>
        <nav aria-label="Range" className="flex gap-1 rounded-xl border border-hairline p-1">
          {RANGES.map((r) => (
            <Link
              key={r}
              href={`/admin/usage?days=${r}`}
              aria-current={r === days ? "page" : undefined}
              className={`rounded-lg px-3 py-1 text-sm font-medium focus-visible:ring-2 focus-visible:ring-teal-600 ${r === days ? "bg-surface-2" : "text-zinc-500 hover:bg-surface-2"}`}
            >
              {`${r}d`}
            </Link>
          ))}
        </nav>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Requests" value={fmt.format(total.requests)} hint={`${pct(total.auto)} started by the app`} />
        <Stat label="Questions and tasks" value={fmt.format(total.runs)} hint={`${fmt.format(people)} people`} />
        <Stat label="Estimated cost" value={formatUsd(total.cost)} hint="At paid list prices; free tier is $0" />
        <Stat label="Failed / over limit" value={`${pct(total.errors)} / ${pct(total.quota)}`} hint={openRequests ? `${openRequests} request${openRequests > 1 ? "s" : ""} waiting` : "No requests waiting"} />
      </div>

      <Section title="Requests per day" note="Hover or focus a bar for the day's detail.">
        <UsageChart days={series} />
        <details className="mt-3">
          <summary className="cursor-pointer text-xs text-zinc-500">Show as table</summary>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <th className={th}>Day</th>
                  <th className={th}>Requests</th>
                  <th className={th}>People</th>
                  <th className={th}>Tokens</th>
                  <th className={th}>Cost</th>
                  <th className={th}>Failed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {series.map((d) => (
                  <tr key={d.day}>
                    <td className={td}>{d.day}</td>
                    <td className={td}>{fmt.format(d.requests)}</td>
                    <td className={td}>{d.users}</td>
                    <td className={td}>{fmt.format(d.input_tokens + d.output_tokens)}</td>
                    <td className={td}>{formatUsd(d.cost_micros)}</td>
                    <td className={td}>{d.errors}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </Section>

      <Section title={`Requests for more${openRequests ? ` (${openRequests} waiting)` : ""}`}>
        <UsageRequests requests={data.requests} />
      </Section>

      <Section title="People" note="Sorted by cost. Flags point at app bugs or loops, not at people.">
        {data.by_user.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <th className={th}>Who</th>
                  <th className={th}>Requests</th>
                  <th className={th}>By app</th>
                  <th className={th}>Failed</th>
                  <th className={th}>Cost</th>
                  <th className={th}>Flags</th>
                  <th className={th}>Boost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {data.by_user.map((u) => (
                  <tr key={u.user_id}>
                    <td className="py-1.5 pr-3">
                      {shortUserLabel(u)}
                      <span className="ml-1.5 text-xs text-zinc-500">{u.tier ?? "free"}</span>
                    </td>
                    <td className={td}>{fmt.format(n(u.requests))}</td>
                    <td className={td}>{fmt.format(n(u.auto_requests))}</td>
                    <td className={td}>{fmt.format(n(u.errors))}</td>
                    <td className={td}>{formatUsd(n(u.cost_micros))}</td>
                    <td className="py-1.5 pr-3 text-xs">
                      {(data.flags[u.user_id] ?? []).map((f) => FLAG_COPY[f]).join(" · ") || <span className="text-zinc-500">—</span>}
                    </td>
                    <td className="py-1.5 pr-3">
                      <BoostControl userId={u.user_id} who={shortUserLabel(u)} boost={n(u.boost_multiplier) || null} until={u.boost_until ?? null} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-zinc-500">No AI use in this range.</p>
        )}
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="By feature">
          <table className="w-full text-sm">
            <thead>
              <tr>
                <th className={th}>Feature</th>
                <th className={th}>Requests</th>
                <th className={th}>Cached</th>
                <th className={th}>Failed</th>
                <th className={th}>Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {data.by_meter.map((m) => (
                <tr key={`${m.surface}:${m.meter}:${m.trigger}`}>
                  <td className="py-1.5 pr-3">
                    {meterOf(m.meter)?.label ?? m.meter}
                    <span className="ml-1.5 text-xs text-zinc-500">{`${m.surface}${m.trigger === "auto" ? " · app" : ""}`}</span>
                  </td>
                  <td className={td}>{fmt.format(n(m.requests))}</td>
                  <td className={td}>{fmt.format(n(m.cached))}</td>
                  <td className={td}>{fmt.format(n(m.errors))}</td>
                  <td className={td}>{formatUsd(n(m.cost_micros))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>

        <Section title="By model">
          <table className="w-full text-sm">
            <thead>
              <tr>
                <th className={th}>Model</th>
                <th className={th}>Requests</th>
                <th className={th}>Tokens</th>
                <th className={th}>Avg time</th>
                <th className={th}>Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {data.by_model.map((m) => (
                <tr key={m.model ?? "none"}>
                  <td className="py-1.5 pr-3 break-all">{m.model ?? "—"}</td>
                  <td className={td}>{fmt.format(n(m.requests))}</td>
                  <td className={td}>{fmt.format(n(m.input_tokens) + n(m.output_tokens))}</td>
                  <td className={td}>{m.avg_latency_ms ? `${(n(m.avg_latency_ms) / 1000).toFixed(1)}s` : "—"}</td>
                  <td className={td}>{formatUsd(n(m.cost_micros))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      </div>

      <Section title="Model pools today" note="Each model's free daily allowance, shared by everyone. Full pools are skipped; when all are full, people see “busy”. Resets at midnight Pacific.">
        {data.pools?.length ? (
          <ul className="divide-y divide-hairline">
            {data.pools.map((p) => {
              const share = poolShare({ rpd: p.rpd, tpd: p.tpd, requests: n(p.requests), tokens: n(p.tokens) });
              return (
                <li key={p.pool} className="flex flex-col gap-1 py-2 text-sm">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-medium">
                      {p.pool}
                      <span className="ml-2 break-all text-xs text-zinc-500">{`${p.provider} · ${p.model}`}</span>
                    </span>
                    <span className="text-xs tabular-nums text-zinc-500">
                      {p.enabled
                        ? `${fmt.format(n(p.requests))}${p.rpd ? ` of ${fmt.format(p.rpd)}` : ""} requests · ${fmt.format(n(p.tokens))}${p.tpd ? ` of ${fmt.format(p.tpd)}` : ""} tokens`
                        : "Off"}
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={`${p.pool} used today`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(share * 100)}
                    className="h-1.5 overflow-hidden rounded-full bg-surface-2"
                  >
                    <div
                      className={share >= 0.95 ? "h-full rounded-full bg-rose-600" : share >= 0.7 ? "h-full rounded-full bg-amber-500" : "h-full rounded-full bg-teal-600"}
                      style={{ width: `${Math.round(share * 100)}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-zinc-500">No pools set up.</p>
        )}
      </Section>

      <Section
        title="Model calls"
        note="From ai_trace: tokens per call (and the share the provider served from cache), tools Decision 1 kept of those sent, calls answered without a tool after a pick, and latency. Run scripts/ai-check.mjs for the same numbers in a terminal."
      >
        {trace?.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <th className={th}>Day</th>
                  <th className={th}>Feature</th>
                  <th className={th}>Model</th>
                  <th className={th}>Calls</th>
                  <th className={th}>Tokens in / out</th>
                  <th className={th}>Cached</th>
                  <th className={th}>Tools kept</th>
                  <th className={th}>No tool</th>
                  <th className={th}>p50 / p95</th>
                </tr>
              </thead>
              <tbody>
                {trace.map((t) => (
                  <tr key={`${t.day}-${t.surface}-${t.meter}-${t.model}`} className="border-t border-hairline">
                    <td className={td}>{t.day.slice(5)}</td>
                    <td className={td}>{t.surface === "task" ? t.meter : t.surface}</td>
                    <td className={`${td} max-w-48 truncate`}>{t.model || "—"}</td>
                    <td className={td}>
                      {t.ok_calls}/{t.calls}
                    </td>
                    <td className={td}>
                      {t.avg_input} / {t.avg_output}
                    </td>
                    <td className={td}>{t.cached_share != null ? `${Math.round(t.cached_share * 100)}%` : "—"}</td>
                    <td className={td}>{t.avg_tools_sent ? `${(t.avg_tools_kept ?? 0).toFixed(1)} of ${t.avg_tools_sent.toFixed(0)}` : "—"}</td>
                    <td className={td}>{t.picked_no_tool}</td>
                    <td className={td}>
                      {(t.p50_latency_ms / 1000).toFixed(1)}s / {(t.p95_latency_ms / 1000).toFixed(1)}s
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-zinc-500">No model calls recorded in this range.</p>
        )}
      </Section>

      <Section
        title="Help misses"
        note="Help questions nothing answered (words only, no account). Write an entry in src/contracts/help/help.ts for the common ones."
      >
        {misses?.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <th className={th}>Asked about</th>
                  <th className={th}>Times</th>
                  <th className={th}>Where</th>
                  <th className={th}>Last</th>
                </tr>
              </thead>
              <tbody>
                {misses.map((m) => (
                  <tr key={m.words} className="border-t border-hairline">
                    <td className={`${td} max-w-72 truncate`}>{m.words}</td>
                    <td className={td}>{m.misses}</td>
                    <td className={td}>{m.surfaces.map((s) => (s === "mcp" ? "Claude" : "Ask")).join(", ")}</td>
                    <td className={td}>{m.last_seen.slice(5, 10)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-zinc-500">No unanswered help questions in this range.</p>
        )}
      </Section>

      <Section title="Providers" note="Every model in use, plus Decision 1. Testing sends one tiny request to each; it doesn't take from the pools.">
        <ProviderTest />
      </Section>

      <Section title="Close to a limit now" note="Open 24-hour windows at 50% or more.">
        {nearToday.length ? (
          <ul className="divide-y divide-hairline">
            {nearToday.map((t) => (
              <li key={`${t.user_id}:${t.meter}`} className="flex justify-between gap-3 py-1.5 text-sm">
                <span>{`${t.label?.trim() || `…${t.user_id.slice(-6)}`} · ${meterOf(t.meter)?.label ?? t.meter}`}</span>
                <span className="tabular-nums text-zinc-500">{`${t.used} of ${t.limit}`}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-zinc-500">Nobody is near a limit.</p>
        )}
      </Section>
    </div>
  );
}
