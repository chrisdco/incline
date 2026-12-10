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
    // Client cache: revisiting a page within 60s (sidebar hop, back to a list)
    // renders instantly instead of a fresh server round trip. Data only changes
    // when the phone syncs, so a minute stale is fine; server actions that write
    // call revalidatePath, which clears this cache.
    staleTimes: { dynamic: 60 },
  },
  // Generated sprites carry a content hash in their name (scripts/gen-body-paths.mjs),
  // so browsers keep them for good; a new figure gets a new URL.
  async headers() {
    return [{ source: "/sprites/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] }];
  },
};

export default nextConfig;
