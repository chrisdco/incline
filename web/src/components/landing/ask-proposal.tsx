"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Undo2 } from "lucide-react";

import { Mascot } from "@/components/mascot";
import { cn } from "@/lib/cn";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600";
const TWEEN = { type: "tween", ease: [0.2, 0, 0, 1], duration: 0.25 } as const;

type Choice = "pending" | "applied" | "dismissed";

/**
 * Ask's proposal card, working: Apply changes the sample routine in place
 * (the fourth set slides in) and offers undo; Not now leaves it alone and
 * says so. Same three outcomes the app has: approve, decline, undo. Nothing
 * here touches real data; it's a sample routine.
 */
export function AskProposal() {
  const [choice, setChoice] = useState<Choice>("pending");
  const applied = choice === "applied";
  const sets = applied ? 4 : 3;

  return (
    <div className="rounded-3xl border border-hairline bg-surface-1 p-5 md:p-6">
      <p className="ml-auto w-fit max-w-[85%] rounded-2xl bg-surface-2 px-3.5 py-2 text-sm">Add a set of bench to Thursday?</p>
      <div className="mt-4 flex gap-2.5" aria-live="polite">
        <span className="mt-0.5 shrink-0">
          <Mascot mood={applied ? "excited" : choice === "dismissed" ? "idle" : "focused"} size={22} />
        </span>
        <p className="text-sm">
          {choice === "pending" ? "Here's the change. It won't happen until you say so." : null}
          {applied ? "Done. Thursday's bench has 4 sets now, starting next session." : null}
          {choice === "dismissed" ? "Okay, Thursday stays as it is. If bench is still stuck next week, I'll bring it up again." : null}
        </p>
      </div>

      <div className="mt-4 rounded-2xl border border-hairline p-4">
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold">Thursday: Push B</p>
          {applied ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-teal-600/10 px-2 py-0.5 text-xs font-semibold text-teal-800 dark:text-teal-200">
              <Check size={12} strokeWidth={3} aria-hidden="true" /> Changed
            </span>
          ) : null}
        </div>
        <div className="mt-3 flex items-center justify-between text-sm">
          <span>Bench press</span>
          <span>
            {choice === "pending" ? (
              <>
                <span className="text-muted line-through">3 sets</span>
                <span className="ml-2 font-semibold text-teal-700 dark:text-teal-300">4 sets</span>
              </>
            ) : (
              <span className={cn("font-semibold", applied && "text-teal-700 dark:text-teal-300")}>{sets} sets</span>
            )}
          </span>
        </div>

        <ol className="mt-3 space-y-1.5 text-sm" aria-label="Bench press sets on Thursday">
          {[1, 2, 3].map((n) => (
            <li key={n} className="flex justify-between rounded-lg bg-surface-2 px-3 py-1.5 text-muted">
              <span>Set {n}</span>
              <span>80 kg × 5</span>
            </li>
          ))}
          <AnimatePresence initial={false}>
            {applied ? (
              <motion.li
                key="set4"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={TWEEN}
                className="overflow-hidden"
              >
                <span className="flex justify-between rounded-lg bg-teal-600/10 px-3 py-1.5 font-semibold text-teal-800 dark:text-teal-200">
                  <span>Set 4</span>
                  <span>80 kg × 5</span>
                </span>
              </motion.li>
            ) : null}
          </AnimatePresence>
        </ol>

        <div className="mt-4 flex flex-wrap gap-2">
          {choice === "pending" ? (
            <>
              <button
                type="button"
                onClick={() => setChoice("applied")}
                className={`inline-flex h-9 items-center rounded-full bg-foreground px-4 text-sm font-semibold text-background hover:opacity-85 ${FOCUS}`}
              >
                Apply
              </button>
              <button
                type="button"
                onClick={() => setChoice("dismissed")}
                className={`inline-flex h-9 items-center rounded-full border border-hairline px-4 text-sm font-semibold hover:bg-surface-2 ${FOCUS}`}
              >
                Not now
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setChoice("pending")}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full border border-hairline px-4 text-sm font-semibold hover:bg-surface-2 ${FOCUS}`}
            >
              {applied ? (
                <>
                  <Undo2 size={14} aria-hidden="true" /> Undo
                </>
              ) : (
                "Show the change again"
              )}
            </button>
          )}
        </div>
      </div>
      <p className="mt-3 text-xs text-muted">
        Try it, it&apos;s a sample routine. In the app, changes are listed in Settings, Connected AI, with undo.
      </p>
    </div>
  );
}
