import { Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { InstallQr } from "@/components/landing/install-qr";
import { Mascot } from "@/components/mascot";
import { ANDROID_URL } from "@/lib/landing";

export const metadata: Metadata = { title: "Welcome", robots: { index: false } };

/** After joining: get the app and sign in with the same account. */
export default function WelcomePage() {
  return (
    <div className="max-w-lg py-8">
      <Mascot mood="happy" size={32} />
      <h1 className="mt-4 text-2xl font-extrabold tracking-tight">You&apos;re in.</h1>
      <p className="mt-2 text-muted">Incline is mostly a phone app. Two steps and you can log your first set.</p>
      <ol className="mt-6 list-decimal space-y-3 pl-5 text-sm">
        <li>Install Incline on your Android phone.</li>
        <li>Open it and sign in with the email you just used. Google works too, if it&apos;s the same address.</li>
      </ol>
      <div className="mt-6 flex flex-wrap gap-3">
        <a
          href={ANDROID_URL}
          className="inline-flex h-11 items-center gap-2 rounded-full bg-foreground px-5 text-sm font-semibold text-background hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
        >
          <Download size={16} aria-hidden="true" /> Get it for Android
        </a>
        <Link
          href="/"
          className="inline-flex h-11 items-center rounded-full border border-hairline px-5 text-sm font-semibold hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
        >
          Look around on the web
        </Link>
      </div>
      <InstallQr className="mt-8 hidden md:flex" />
    </div>
  );
}
