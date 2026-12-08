"use client";

import { useState, useTransition } from "react";

import { testProvidersAction, type ProviderCheck } from "@/lib/usage-actions";

/**
 * Live check of each configured AI provider: a tiny streamed call with a
 * tool, like Ask's, for every model row plus Decision 1, and the models each
 * key lists. Switching models is a row change in ai_models (docs/decisions/AI-USAGE.md, "Switching models").
 */
export default function ProviderTest() {
  const [pending, start] = useTransition();
  const [rows, setRows] = useState<ProviderCheck[] | null | "failed">(null);
  return (
    <div className="flex flex-col gap-3">
      <div>
        <button
          type="button"
          disabled={pending}
          onClick={() => start(async () => setRows((await testProvidersAction()) ?? "failed"))}
          className="rounded-xl border border-hairline px-3 py-1.5 text-sm font-medium hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-50"
        >
          {pending ? "Testing…" : "Test providers"}
        </button>
      </div>
      {rows === "failed" ? <p className="text-sm text-zinc-500">Couldn&apos;t run the test. Try again.</p> : null}
      {Array.isArray(rows) ? (
        <ul className="divide-y divide-hairline">
          {rows.map((p) => (
            <li key={p.slot} className="flex flex-col gap-1 py-2 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-medium">
                  {p.slot}
                  <span className="ml-2 break-all text-xs text-zinc-500">{`${p.provider ?? "?"} · ${p.model}${p.uses?.length ? ` · ${p.uses.join(", ")}` : ""}`}</span>
                </span>
                <span className={`text-xs tabular-nums ${p.ok ? "text-teal-700 dark:text-teal-400" : "text-red-600 dark:text-red-400"}`}>
                  {p.ok ? `Works · ${(p.latency_ms / 1000).toFixed(1)}s` : `Failed (${p.status || "no answer"})`}
                </span>
              </div>
              <p className="text-xs text-zinc-500">
                {p.ok
                  ? p.slot === "decision"
                    ? `Answered · usage reported ${p.usage ? "yes" : "no"}`
                    : `Tool call ${p.tool_call ? "yes" : "no"} · usage reported ${p.usage ? "yes" : "no"}`
                  : (p.error?.slice(0, 200) ?? "")}
              </p>
              {p.models?.length ? (
                <details>
                  <summary className="cursor-pointer text-xs text-zinc-500">{`${p.models.length} models available`}</summary>
                  <p className="mt-1 break-words text-xs text-zinc-500">{p.models.join(", ")}</p>
                </details>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
