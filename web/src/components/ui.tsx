import type { ReactNode } from "react";

import { cn } from "@/lib/cn";
import Link from "next/link";

import { Mascot, MascotAmbient } from "@/components/mascot";
import type { MascotActName, MascotMood, MascotProp } from "../../../src/contracts/visual/mascot";

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn("rounded-2xl border border-hairline bg-surface-1 p-5", className)}>
      {children}
    </div>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between">
      <h2 className="text-sm font-semibold tracking-wide text-zinc-500 uppercase">{children}</h2>
      {action}
    </div>
  );
}

export function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div>
      <p className="text-xs text-zinc-500">{label}</p>
      <p className="mt-0.5 text-2xl font-bold tracking-tight">{value}</p>
      {sub ? <p className="mt-0.5 text-xs text-zinc-500">{sub}</p> : null}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  steps,
  mood = "idle",
  prop,
  act,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  /** First-run pages: 2–3 real ways to start, as rows under the title (instead of one action). */
  steps?: { label: string; hint?: string; href: string }[];
  /** The character's reaction (src/contracts/visual/mascot.ts); hidden when the person turned it off. */
  mood?: MascotMood;
  /** A still prop held at the face's edge (MASCOT.md → Props). */
  prop?: MascotProp;
  /** Or a moving pose: `search` for a search or filter with no match. */
  act?: MascotActName;
}) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-zinc-300 px-6 py-12 text-center dark:border-zinc-700">
      <MascotAmbient>
        <Mascot mood={mood} prop={prop} act={act} size={32} />
      </MascotAmbient>
      <p className="mt-3 font-semibold">{title}</p>
      {description ? <p className="mt-1 max-w-sm text-sm text-zinc-500">{description}</p> : null}
      {steps?.length ? (
        <ul className="mt-5 w-full max-w-sm divide-y divide-hairline border-y border-hairline text-left">
          {steps.map((st) => (
            <li key={st.href}>
              <Link href={st.href} prefetch={false} className="flex items-center justify-between gap-3 py-3 outline-none hover:text-teal-700 focus-visible:ring-2 focus-visible:ring-teal-600 dark:hover:text-teal-300">
                <span>
                  <span className="block text-sm font-medium">{st.label}</span>
                  {st.hint ? <span className="block text-xs text-zinc-500">{st.hint}</span> : null}
                </span>
                <span aria-hidden="true" className="text-zinc-400">›</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : action ? (
        <div className="mt-4">{action}</div>
      ) : null}
    </div>
  );
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "accent" | "success" }) {
  const tones = {
    neutral: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
    accent: "bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300",
    success: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
  } as const;
  return <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium", tones[tone])}>{children}</span>;
}
