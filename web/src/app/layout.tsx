import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { ThemeProvider } from "next-themes";
import { auth } from "@/lib/auth";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

import { AccessProvider } from "@/components/access-provider";
import { ClerkThemed } from "@/components/clerk-themed";
import { DevWarm } from "@/components/dev-warm";
import { CommandPalette } from "@/components/command-palette";
import { PendingMain } from "@/components/pending-main";
import { RefreshOnReturn } from "@/components/refresh-on-return";
import { Sidebar } from "@/components/sidebar";
import { PausedNotice } from "@/components/feature-off";
import { getMyAccess } from "@/lib/access";
import { getShellData } from "@/lib/shell";
import { MascotLookProvider } from "@/components/mascot";
import { getMascot } from "@/lib/queries";
import { DEFAULT_MASCOT } from "../../../src/contracts/visual/mascot";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Incline: a strength log that explains itself", template: "%s · Incline" },
  description:
    "Log lifts fast, offline. See what's working, what stalled and why, in plain words. On your phone, the web, and in Claude.",
  applicationName: "Incline",
  openGraph: { type: "website", siteName: "Incline" },
  twitter: { card: "summary_large_image" },
  appleWebApp: { capable: true, title: "Incline", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f5f7" },
    { media: "(prefers-color-scheme: dark)", color: "#111113" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { userId } = await auth();
  const [look, mine] = userId ? await Promise.all([getMascot(), getMyAccess()]) : [DEFAULT_MASCOT, { access: null, admin: false, coaches: false }];
  return (
    <html lang="en" suppressHydrationWarning className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full bg-background text-foreground md:flex">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <ClerkThemed>
          <MascotLookProvider look={look}>
          {userId ? (
            <AccessProvider value={mine}>
            <CommandPalette />
            <RefreshOnReturn />
            {process.env.NODE_ENV === "development" ? <DevWarm server={process.pid} /> : null}
            {/* Not awaited: the sidebar paints its links at once and streams the live parts. */}
            <Sidebar shell={getShellData()} />
          <div className="relative min-w-0 flex-1">
            <div className="mx-auto max-w-5xl px-4 pt-6 pb-24 md:px-8 md:py-8">
              <a
                href="#main"
                className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-zinc-900 focus:px-4 focus:py-2 focus:text-sm focus:text-white"
              >
                Skip to content
              </a>
              <main id="main">
                {mine.access?.status === "suspended" ? <PausedNotice /> : null}
                <PendingMain>{children}</PendingMain>
              </main>
            </div>
          </div>
            </AccessProvider>
          ) : (
            // Signed out: the landing page and sign-in own the whole width.
            <div className="relative min-w-0 flex-1">
              <main id="main">{children}</main>
            </div>
          )}
          </MascotLookProvider>
          </ClerkThemed>
        </ThemeProvider>
        {/* Both load after hydration; no cookies, no PII. */}
        <SpeedInsights />
        <Analytics />
      </body>
    </html>
  );
}
