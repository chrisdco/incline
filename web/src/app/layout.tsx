import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { ThemeProvider } from "next-themes";
import { auth } from "@clerk/nextjs/server";
import { Bricolage_Grotesque, Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

import { ClerkThemed } from "@/components/clerk-themed";
import { CommandPalette } from "@/components/command-palette";
import { Sidebar, DesktopUserButton } from "@/components/sidebar";
import { MascotLookProvider } from "@/components/mascot";
import { getMascot } from "@/lib/queries";
import { DEFAULT_MASCOT } from "../../../src/contracts/visual/mascot";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
/** Display only: headlines and big numbers on the landing page (web/DESIGN.md). */
const display = Bricolage_Grotesque({ variable: "--font-display-face", subsets: ["latin"], axes: ["wdth", "opsz"] });

export const metadata: Metadata = {
  title: { default: "Incline: a strength log that explains itself", template: "%s · Incline" },
  description:
    "Log lifts fast, offline. See what's working, what stalled and why, in plain words. On your phone, the web, and in Claude.",
  applicationName: "Incline",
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
  const look = userId ? await getMascot() : DEFAULT_MASCOT;
  return (
    <html lang="en" suppressHydrationWarning className={`${geistSans.variable} ${geistMono.variable} ${display.variable} h-full antialiased`}>
      <body className="min-h-full bg-background text-foreground md:flex">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <ClerkThemed>
          <MascotLookProvider look={look}>
          {userId ? (
            <>
            <CommandPalette />
            <Sidebar />
          <div className="relative min-w-0 flex-1">
            <div className="mx-auto max-w-5xl px-4 py-6 md:px-8">
              <a
                href="#main"
                className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-zinc-900 focus:px-4 focus:py-2 focus:text-sm focus:text-white"
              >
                Skip to content
              </a>
              <div className="relative mb-4 flex justify-end">
                <DesktopUserButton />
              </div>
              <main id="main">{children}</main>
            </div>
          </div>
            </>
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
