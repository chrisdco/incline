import type { NextConfig } from "next";

// Demo builds (src/lib/demo/flag.ts) are local only; a hosted build must never carry them.
if (process.env.VERCEL && (process.env.NEXT_PUBLIC_INCLINE_DEMO || process.env.NEXT_PUBLIC_INCLINE_DEMO_BUILD)) {
  throw new Error("Demo mode is local only: unset NEXT_PUBLIC_INCLINE_DEMO on Vercel.");
}

const nextConfig: NextConfig = {
  // Demo runs are for screenshots: keep the dev badge off the bottom bar.
  ...(process.env.NEXT_PUBLIC_INCLINE_DEMO ? { devIndicators: false as const } : {}),
  experimental: {
    // Barrel imports (lucide-react) resolve to per-module imports.
    optimizePackageImports: ["lucide-react"],
    // Client cache: a page you visited or pointed at (intent-link.tsx) stays for
    // 5 minutes, so going back to it is instant. Data only changes when the phone
    // syncs: coming back to the tab refreshes (refresh-on-return.tsx), and server
    // actions that write call revalidatePath, which clears this cache.
    staleTimes: { dynamic: 300, static: 300 },
  },
  // Generated sprites carry a content hash in their name (scripts/gen-body-paths.mjs),
  // so browsers keep them for good; a new figure gets a new URL.
  async headers() {
    return [{ source: "/sprites/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] }];
  },
};

export default nextConfig;
