import { SignUp } from "@clerk/nextjs";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { BrandAmbient } from "@/components/brand-ambient";
import { InclineMark } from "@/components/incline-mark";
import { Mascot } from "@/components/mascot";
import { auth } from "@/lib/auth";
import { weekKey } from "../../../../../src/contracts/visual/ask-scenes";

export const metadata: Metadata = { title: "Join", robots: { index: false }, referrer: "no-referrer" };

/**
 * Where an invitation link lands (docs/decisions/PEOPLE.md). Clerk adds
 * `__clerk_ticket`; its form reads it, verifies the email and creates the
 * account. Without a ticket there is nothing to fill in, so say what to do.
 * Later steps (/join/sso-callback after Google, /join/continue) may drop the
 * ticket from the address, so they always show the form.
 */
export default async function JoinPage({
  params: routeParams,
  searchParams,
}: {
  params: Promise<{ step?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ userId }, { step }, params] = await Promise.all([auth(), routeParams, searchParams]);
  // Already signed in: the ticket is for an account they have (or someone else's invite).
  if (userId) redirect("/welcome");
  // Clerk names what the link is for; an invite that was already used is a sign-in.
  if (params.__clerk_status === "sign_in" || params.__clerk_status === "complete") redirect("/sign-in");
  const invited = typeof params.__clerk_ticket === "string" || !!step?.length;
  return (
    <div className="mx-auto flex min-h-dvh max-w-5xl flex-col px-4 py-6 md:px-8">
      <BrandAmbient scene="mark" week={weekKey()} />
      <Link href="/" className="relative flex items-center gap-2.5 self-start rounded-xl">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-zinc-50 dark:bg-surface-2">
          <InclineMark size={34} />
        </span>
        <span className="text-lg font-extrabold tracking-tight">Incline</span>
      </Link>
      <div className="relative grid flex-1 items-center gap-10 py-10 md:grid-cols-[1fr_minmax(0,25rem)] md:gap-16">
        <section>
          <Mascot mood={invited ? "happy" : "idle"} size={32} />
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight md:text-4xl">{invited ? "You're invited to Incline." : "Incline is invite only."}</h1>
          <p className="mt-3 max-w-md text-muted">
            {invited
              ? "Create your account here, then sign in with it in the app on your phone."
              : "Open the link in your invitation to create an account. If it has stopped working, ask the person who invited you for a new one."}
          </p>
          {invited ? null : (
            <Link
              href="/sign-in"
              className="mt-6 inline-flex h-11 items-center rounded-full border border-hairline bg-surface-1 px-5 text-sm font-semibold hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
            >
              I have an account
            </Link>
          )}
        </section>
        {invited ? (
          <section aria-label="Create your account" className="min-h-[29rem] w-full">
            <SignUp routing="path" path="/join" signInUrl="/sign-in" forceRedirectUrl="/welcome" />
          </section>
        ) : null}
      </div>
    </div>
  );
}
