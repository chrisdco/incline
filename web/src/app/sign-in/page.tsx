import { SignIn } from "@clerk/nextjs";
import { ClipboardList, Dumbbell, TrendingUp } from "lucide-react";

import { InclineMark } from "@/components/incline-mark";
import { ThemeToggle } from "@/components/theme-toggle";

const DOORS = [
  { icon: Dumbbell, title: "Every workout", body: "Sets, PRs and notes from your phone, on a bigger screen." },
  { icon: ClipboardList, title: "Routines and programs", body: "Plan the week here; it syncs to the app." },
  { icon: TrendingUp, title: "Progress", body: "Strength, volume per muscle and what has stalled." },
];

// Calm, type-led entry (docs/design/ASK-UI.md). The brand ambient from the
// app's Ask fades in from the top; the accent appears once, on the button.
export default function SignInPage() {
  return (
    <div className="flex min-h-[calc(100dvh-3rem)] flex-col">
      <div className="brand-ambient" aria-hidden="true" />
      <div className="relative flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-zinc-50 dark:bg-surface-2">
            <InclineMark size={34} />
          </span>
          <span className="text-lg font-extrabold tracking-tight">Incline</span>
        </div>
        <ThemeToggle />
      </div>

      <div className="relative grid flex-1 items-center gap-10 py-10 md:grid-cols-[1fr_minmax(0,25rem)] md:gap-16">
        <section>
          <h1 className="text-3xl font-extrabold tracking-tight md:text-4xl">Your training, on a bigger screen.</h1>
          <p className="mt-3 max-w-md text-muted">Sign in with the same account you use in the Incline app.</p>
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
          <SignIn routing="hash" withSignUp />
        </section>
      </div>
    </div>
  );
}
