import { SignIn } from "@clerk/nextjs";
import { redirect } from "next/navigation";

import { DEMO } from "@/lib/demo/flag";
import { ClipboardList, Dumbbell, TrendingUp } from "lucide-react";

import { BrandAmbient } from "@/components/brand-ambient";
import { InclineMark } from "@/components/incline-mark";
import { Mascot } from "@/components/mascot";
import Link from "next/link";
import { ThemeToggle } from "@/components/theme-toggle";
import { weekKey } from "../../../../src/contracts/visual/ask-scenes";

const DOORS = [
  { icon: Dumbbell, title: "Every workout", body: "Sets, PRs and notes from your phone, on a bigger screen." },
  { icon: ClipboardList, title: "Routines and programs", body: "Plan the week here; it syncs to the app." },
  { icon: TrendingUp, title: "Progress", body: "Strength, volume per muscle and what has stalled." },
];

/**
 * Clerk's card loads after the page (its script, then a round trip). Hold its
 * place at the same size so nothing jumps when it arrives.
 */
function SignInSkeleton() {
  return (
    <div role="status" aria-label="Loading sign-in" className="flex min-h-[29rem] w-full max-w-[25rem] flex-col gap-4 rounded-2xl border border-hairline bg-surface-1 p-8">
      <div className="mx-auto h-5 w-40 animate-pulse rounded bg-surface-2 motion-reduce:animate-none" />
      <div className="mx-auto h-3.5 w-56 animate-pulse rounded bg-surface-2 motion-reduce:animate-none" />
      <div className="mt-4 h-10 animate-pulse rounded-lg bg-surface-2 motion-reduce:animate-none" />
      <div className="h-px bg-hairline" />
      <div className="h-3 w-24 animate-pulse rounded bg-surface-2 motion-reduce:animate-none" />
      <div className="h-10 animate-pulse rounded-lg bg-surface-2 motion-reduce:animate-none" />
      <div className="h-10 animate-pulse rounded-lg bg-surface-2 motion-reduce:animate-none" />
    </div>
  );
}

// Calm, type-led entry (docs/design/ASK-UI.md). The brand ambient from the
// app's Ask fades in from the top; the accent appears once, on the button.
export default function SignInPage() {
  // Demo mode (lib/demo/flag.ts) is always signed in.
  if (DEMO) redirect("/");
  return (
    <div className="mx-auto flex min-h-dvh max-w-5xl flex-col px-4 py-6 md:px-8">
      <BrandAmbient scene="mark" week={weekKey()} />
      <div className="relative flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2.5 rounded-xl">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-zinc-50 dark:bg-surface-2">
            <InclineMark size={34} />
          </span>
          <span className="text-lg font-extrabold tracking-tight">Incline</span>
          <Mascot mood="idle" size={22} />
        </Link>
        <ThemeToggle />
      </div>

      <div className="relative grid flex-1 items-center gap-10 py-10 md:grid-cols-[1fr_minmax(0,25rem)] md:gap-16">
        <section>
          <h1 className="text-3xl font-extrabold tracking-tight md:text-4xl">Your training, on a bigger screen.</h1>
          <p className="mt-3 max-w-md text-muted">Sign in with the same account you use in the Incline app. New accounts are by invitation for now.</p>
          <ul className="mt-8 max-w-md divide-y divide-hairline border-y border-hairline">
            {DOORS.map(({ icon: Icon, title, body }) => (
              <li key={title} className="flex gap-3 py-3.5">
                <Icon size={18} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold">{title}</p>
                  <p className="text-sm text-muted">{body}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
        <section aria-label="Sign in" className="w-full">
          <SignIn routing="hash" fallback={<SignInSkeleton />} />
        </section>
      </div>
    </div>
  );
}
