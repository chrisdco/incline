"use client";

import { useState, useTransition } from "react";
import {
  Bot,
  Eye,
  History,
  PencilLine,
  Plus,
  RotateCcw,
  Trash2,
  Undo2,
} from "lucide-react";

import {
  activityTitle,
  canUndo,
  capabilityGroups,
  MCP_CLIENTS,
  setupText,
  TOKEN_ACCESS_COPY,
  tokenAccessOf,
  UNDO_ERRORS,
  type ActivityItem,
  type TokenAccess,
} from "../../../src/contracts/mcp/activity";
import {
  mintTokenAction,
  restoreTokenAction,
  revokeTokenAction,
  undoActivityAction,
  type McpToken,
} from "@/lib/mcp-actions";
import { Card, SectionTitle } from "@/components/ui";
import { CopyPromptBox } from "@/components/ui-stacks/copy-prompt-box";
import { Timeline, type TimelineEvent } from "@/components/ui-stacks/timeline";
import { cn } from "@/lib/cn";

const GROUPS = capabilityGroups();
const GROUP_ICON = { read: Eye, add: Plus, change: PencilLine } as const;

const chip = (on: boolean) =>
  cn(
    "rounded-full border px-3 py-1 text-sm focus-visible:ring-2 focus-visible:ring-teal-600 outline-none",
    on
      ? "border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-950 dark:text-teal-200"
      : "border-hairline hover:bg-surface-2",
  );

/** "Today", "Yesterday" or "Dec 3": the timeline's day label. */
function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const days = Math.round(
    (new Date(today.toDateString()).getTime() -
      new Date(d.toDateString()).getTime()) /
      86_400_000,
  );
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function fmtTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function ConnectedAiClient({
  serverUrl,
  tokens,
  activity,
}: {
  serverUrl: string;
  tokens: McpToken[] | null;
  activity: ActivityItem[] | null;
}) {
  const [label, setLabel] =
    useState<(typeof MCP_CLIENTS)[number]>("Claude Code");
  const [access, setAccess] = useState<TokenAccess>("write");
  const [fresh, setFresh] = useState<{ token: string; label: string } | null>(
    null,
  );
  const [message, setMessage] = useState<{
    text: string;
    tone: "error" | "ok";
  } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const connect = () =>
    start(async () => {
      setMessage(null);
      const res = await mintTokenAction(label, access);
      if (res.ok) {
        setFresh({ token: res.token, label: res.label });
      } else setMessage({ text: res.error, tone: "error" });
    });

  const revoke = (t: McpToken) => {
    if (!window.confirm(`Disconnect ${t.label}? It stops working right away.`))
      return;
    setBusy(t.id);
    start(async () => {
      const ok = await revokeTokenAction(t.id);
      setBusy(null);
      if (!ok)
        setMessage({ text: "Couldn't disconnect. Try again.", tone: "error" });
    });
  };

  const restore = (t: McpToken) => {
    setBusy(t.id);
    start(async () => {
      const ok = await restoreTokenAction(t.id);
      setBusy(null);
      if (!ok)
        setMessage({
          text: "Couldn't allow it again. Try again.",
          tone: "error",
        });
    });
  };

  const undo = (a: ActivityItem) => {
    const what =
      a.tool === "create_routine"
        ? `This removes ${a.target_name}.`
        : `${a.target_name} goes back to how it was before.`;
    if (!window.confirm(`Undo this change? ${what}`)) return;
    setBusy(a.id);
    start(async () => {
      const res = await undoActivityAction(a.id);
      setBusy(null);
      setMessage(
        res.ok
          ? {
              text: "Undone. Your phone picks it up on its next sync.",
              tone: "ok",
            }
          : { text: UNDO_ERRORS[res.error], tone: "error" },
      );
    });
  };

  return (
    <>
      <p
        aria-live="polite"
        className={cn(
          "text-sm",
          message?.tone === "error"
            ? "text-red-600 dark:text-red-400"
            : "text-emerald-700 dark:text-emerald-400",
          !message && "sr-only",
        )}
      >
        {message?.text ?? ""}
      </p>

      <Card>
        <SectionTitle>What they can do</SectionTitle>
        <ul className="flex flex-col gap-3">
          {GROUPS.map((g) => {
            const I = GROUP_ICON[g.key];
            return (
              <li key={g.key} className="flex items-start gap-3">
                <I
                  aria-hidden
                  className="mt-0.5 size-4 shrink-0 text-zinc-500"
                />
                <div className="min-w-0">
                  <p className="text-sm font-medium">{g.title}</p>
                  <p className="text-sm text-zinc-500">{g.note}</p>
                  <p className="mt-1 text-xs text-zinc-500">
                    {g.tools.map((t) => t.title).join(" · ")}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-xs text-zinc-500">
          A read-only connection can’t add or change anything. Nothing can
          delete a whole routine or program.
        </p>
      </Card>

      {fresh ? (
        <Card>
          <SectionTitle>{`${fresh.label} code`}</SectionTitle>
          <p className="text-sm text-zinc-500">
            Shown once. Anyone with this code can reach your training data, so
            use it only in your own apps.
          </p>
          {/* UI Stacks copy box: the setup, one Copy, a clear Copied. */}
          <CopyPromptBox
            className="mt-3"
            prompt={setupText(serverUrl, fresh.token)}
            label={`Setup for ${fresh.label}`}
            copyLabel="Copy setup"
            copiedLabel="Copied"
          />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setFresh(null)}
              className="rounded-xl border border-hairline px-4 py-2 text-sm font-medium hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600"
            >
              Done
            </button>
          </div>
          <p className="mt-3 text-xs text-zinc-500">
            Claude Code: run the first line in a terminal. Other apps: add a
            remote MCP server with the address and Authorization header above.
          </p>
        </Card>
      ) : null}

      <Card>
        <SectionTitle>Connected</SectionTitle>
        {tokens === null ? (
          <p className="text-sm text-zinc-500">
            Couldn’t load connections. Reload to try again.
          </p>
        ) : tokens.length === 0 ? (
          <p className="text-sm text-zinc-500">No AI apps connected yet.</p>
        ) : (
          <ul className="divide-y divide-hairline">
            {tokens.map((t) => (
              <li key={t.id} className="flex items-center gap-3 py-2.5">
                <Bot aria-hidden className="size-4 shrink-0 text-zinc-500" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{t.label}</p>
                  <p className="text-xs text-zinc-500">
                    {t.revoked_at
                      ? "Disconnected · blocked until you allow it again"
                      : `${TOKEN_ACCESS_COPY[tokenAccessOf(t.scopes ?? ["read", "write"])].label}${t.kind === "oauth" ? " · signed in from the app" : ""} · ${
                          t.last_used_at
                            ? `last used ${fmtDate(t.last_used_at)}`
                            : `added ${fmtDate(t.created_at)}, not used yet`
                        }`}
                  </p>
                </div>
                {t.revoked_at ? (
                  <button
                    type="button"
                    onClick={() => restore(t)}
                    disabled={busy !== null}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-hairline px-3 py-1.5 text-sm font-medium hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-50"
                  >
                    <RotateCcw aria-hidden className="size-4" />
                    Allow again
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => revoke(t)}
                    disabled={busy !== null}
                    aria-label={`Disconnect ${t.label}`}
                    className="rounded-lg p-2 text-red-600 hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-50 dark:text-red-400"
                  >
                    <Trash2 aria-hidden className="size-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <SectionTitle>New connection</SectionTitle>
        <div className="flex flex-col gap-3">
          <div
            role="radiogroup"
            aria-label="App"
            className="flex flex-wrap gap-1.5"
          >
            {MCP_CLIENTS.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={label === c}
                onClick={() => setLabel(c)}
                className={chip(label === c)}
              >
                {c}
              </button>
            ))}
          </div>
          <div
            role="radiogroup"
            aria-label="Access"
            className="flex flex-wrap gap-1.5"
          >
            {(["write", "read"] as const).map((a) => (
              <button
                key={a}
                type="button"
                role="radio"
                aria-checked={access === a}
                onClick={() => setAccess(a)}
                className={chip(access === a)}
              >
                {TOKEN_ACCESS_COPY[a].label}
              </button>
            ))}
          </div>
          <p className="text-sm text-zinc-500">
            {TOKEN_ACCESS_COPY[access].detail}
          </p>
          <button
            type="button"
            onClick={connect}
            disabled={pending}
            className="inline-flex items-center gap-2 self-start rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-60"
          >
            <Plus aria-hidden className="size-4" />
            {pending && !busy ? "Connecting…" : `Connect ${label}`}
          </button>
        </div>
      </Card>

      <Card>
        <SectionTitle>Activity</SectionTitle>
        {activity === null ? (
          <p className="text-sm text-zinc-500">
            Couldn’t load activity. Reload to try again.
          </p>
        ) : activity.length === 0 ? (
          <p className="text-sm text-zinc-500">
            Nothing yet. Routines and programs an AI app adds or changes show up
            here, with Undo.
          </p>
        ) : (
          // UI Stacks timeline: one dot per change, grouped by day, newest first.
          <Timeline
            aria-label="Changes made by AI apps"
            visible={8}
            moreLabel={(n) => `Show ${n} more`}
            events={activity.map(
              (a): TimelineEvent => ({
                id: a.id,
                title: activityTitle(a),
                day: dayLabel(a.created_at),
                time: fmtTime(a.created_at),
                dateTime: a.created_at,
                icon: a.undone_at ? (
                  <Undo2 aria-hidden className="size-4" />
                ) : (
                  <History aria-hidden className="size-4" />
                ),
                tone: a.undone_at ? "neutral" : "select",
                body: (
                  <div className="flex flex-col gap-2">
                    {a.undone_at ? (
                      <p className="text-xs text-zinc-500">{`Undone ${fmtDate(a.undone_at)}`}</p>
                    ) : null}
                    {a.changes.length ? (
                      <ul className="list-disc pl-4 text-xs text-zinc-500">
                        {a.changes.slice(0, 6).map((c, i) => (
                          <li key={i}>{c}</li>
                        ))}
                        {a.changes.length > 6 ? (
                          <li>{`+${a.changes.length - 6} more`}</li>
                        ) : null}
                      </ul>
                    ) : null}
                    {canUndo(a) ? (
                      <button
                        type="button"
                        onClick={() => undo(a)}
                        disabled={busy !== null}
                        className="inline-flex items-center gap-1.5 self-start rounded-xl border border-hairline px-3 py-1.5 text-sm font-medium hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-50"
                      >
                        <Undo2 aria-hidden className="size-4" />
                        {busy === a.id ? "Undoing…" : "Undo"}
                      </button>
                    ) : null}
                  </div>
                ),
              }),
            )}
          />
        )}
      </Card>
    </>
  );
}
