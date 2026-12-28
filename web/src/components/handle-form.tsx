"use client";

import { useActionState } from "react";

import { claimHandleAction } from "@/lib/profile-actions";
import { HANDLE_CHANGES_PER_WINDOW, HANDLE_WINDOW_DAYS } from "../../../src/contracts/social/handle";

/** Claim or change the @username through claim_handle (same rules as the app). */
export function HandleForm({ current }: { current: string | null }) {
  const [state, action, pending] = useActionState(claimHandleAction, null);
  return (
    <form action={action} className="flex flex-col gap-2">
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-zinc-500">Username</span>
        <div className="flex gap-2">
          <span className="flex flex-1 items-center rounded-xl border border-zinc-300 bg-white px-3 dark:border-zinc-700 dark:bg-zinc-950">
            <span className="text-zinc-500">@</span>
            <input
              name="handle"
              defaultValue={current ?? ""}
              autoComplete="off"
              spellCheck={false}
              maxLength={21}
              className="w-full bg-transparent px-1 py-2 lowercase outline-none"
            />
          </span>
          <button
            type="submit"
            disabled={pending}
            className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {pending ? "Claiming…" : current ? "Change" : "Claim"}
          </button>
        </div>
      </label>
      <p aria-live="polite" className={state ? (state.ok ? "text-xs text-teal-600" : "text-xs text-red-600") : "text-xs text-zinc-500"}>
        {state?.message ??
          `3–20 letters, numbers, _ or . · lowercase · change it ${HANDLE_CHANGES_PER_WINDOW} times every ${HANDLE_WINDOW_DAYS} days.`}
      </p>
    </form>
  );
}
