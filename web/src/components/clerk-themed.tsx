"use client";

import { ClerkProvider } from "@clerk/nextjs";
import { useTheme } from "next-themes";

import { clerkAppearance } from "@/lib/clerk-appearance";
import { DEMO } from "@/lib/demo/flag";

/** ClerkProvider that follows the site's light/dark theme (next-themes). */
export function ClerkThemed({ children }: { children: React.ReactNode }) {
  return DEMO ? <>{children}</> : <ClerkThemedProvider>{children}</ClerkThemedProvider>;
}

function ClerkThemedProvider({ children }: { children: React.ReactNode }) {
  const { resolvedTheme } = useTheme();
  return (
    <ClerkProvider appearance={clerkAppearance(resolvedTheme === "dark" ? "dark" : "light")} signInUrl="/sign-in">
      {children}
    </ClerkProvider>
  );
}
