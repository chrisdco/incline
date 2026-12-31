"use client";

import { useEffect } from "react";

import { Mascot } from "@/components/mascot";
import { reportError } from "@/lib/report-error";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    void reportError(error);
  }, [error]);
  return (
    <div className="flex flex-col items-center rounded-2xl border border-red-200 bg-red-50 px-6 py-12 text-center dark:border-red-900 dark:bg-red-950/30">
      <Mascot mood="concerned" size={28} />
      <p className="mt-3 font-semibold">Something went wrong</p>
      <p className="mt-1 max-w-md text-sm text-zinc-500">{error.message || "Please try again."}</p>
      <button
        onClick={() => reset()}
        className="mt-4 rounded-full bg-zinc-900 px-5 py-2 text-sm font-semibold text-white dark:bg-white dark:text-zinc-900"
      >
        Try again
      </button>
    </div>
  );
}
