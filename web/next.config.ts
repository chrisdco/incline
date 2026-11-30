import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Barrel imports (lucide-react) resolve to per-module imports.
    optimizePackageImports: ["lucide-react"],
    // Client cache: revisiting a page within 60s (sidebar hop, back to a list)
    // renders instantly instead of a fresh server round trip. Data only changes
    // when the phone syncs, so a minute stale is fine; server actions that write
    // call revalidatePath, which clears this cache.
    staleTimes: { dynamic: 60 },
  },
};

export default nextConfig;
