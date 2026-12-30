"use client";

import { useState } from "react";
import { useAuth } from "@/lib/client-auth";
import { createClient } from "@supabase/supabase-js";

import { Card, SectionTitle } from "@/components/ui";
import { readEverything, readWorkouts, setsCsv } from "@/lib/export-data";

type ExportFormat = "json" | "csv";

export default function ExportClient() {
  const { userId, getToken } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exported, setExported] = useState<{ workouts: number; sets: number } | null>(null);

  async function run(format: ExportFormat) {
    setBusy(true);
    setError(null);
    setExported(null);
    try {
      const token = await getToken();
      if (!token || !userId) throw new Error("Your sign-in expired. Reload and sign in again.");
      const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        { global: { headers: { Authorization: `Bearer ${token}` } } },
      );
      const stamp = new Date().toISOString().slice(0, 10);
      const log = format === "json" ? await readEverything(supabase, userId) : await readWorkouts(supabase, userId);
      if (format === "json") download(`incline-export-${stamp}.json`, JSON.stringify(log, null, 2), "application/json");
      else download(`incline-export-${stamp}.csv`, setsCsv(log), "text/csv");
      setExported({ workouts: log.workouts.length, sets: log.sets.length });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <SectionTitle>Download your data</SectionTitle>
      <p className="mb-4 text-sm text-zinc-500">JSON holds everything: workouts, routines, plans, body log, gyms and your Friends lists. CSV is one table with every set.</p>
      {error ? <p role="alert" className="mb-3 text-sm text-red-600">{error}</p> : null}
      {exported ? (
        <p aria-live="polite" className="mb-3 text-sm text-emerald-700 dark:text-emerald-300">
          Exported {exported.workouts} workouts with {exported.sets} sets.
        </p>
      ) : null}
      <div className="flex gap-2">
        <button
          onClick={() => void run("json")}
          disabled={busy}
          className="rounded-full bg-zinc-900 px-5 py-2 text-sm font-semibold text-white disabled:opacity-50 hover:bg-zinc-700 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          {busy ? "Working…" : "Export JSON"}
        </button>
        <button
          onClick={() => void run("csv")}
          disabled={busy}
          className="rounded-full border border-zinc-300 px-5 py-2 text-sm font-semibold disabled:opacity-50 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
        >
          {busy ? "Working…" : "Export CSV"}
        </button>
      </div>
    </Card>
  );
}

function download(filename: string, text: string, type: string) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
