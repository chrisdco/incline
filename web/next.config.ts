import type { NextConfig } from "next";

// Demo builds (src/lib/demo/flag.ts) are local only; a hosted build must never carry them.
if (process.env.VERCEL && (process.env.NEXT_PUBLIC_INCLINE_DEMO || process.env.NEXT_PUBLIC_INCLINE_DEMO_BUILD)) {
  throw new Error("Demo mode is local only: unset NEXT_PUBLIC_INCLINE_DEMO on Vercel.");
}

const PROTECTION = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];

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
  // Protection every page is sent with, checked in src/lib/__tests__/web-headers.test.ts. No other site may
  // put Incline in a frame (someone could lay a fake page over our buttons), browsers must not guess
  // file types, other sites learn only our address and not the page, and camera, microphone,
  // location and payment stay off because nothing here uses them.
  // Generated sprites carry a content hash in their name (scripts/gen-body-paths.mjs),
  // so browsers keep them for good; a new figure gets a new URL.
  async headers() {
    return [{ source: "/:path*", headers: PROTECTION }, { source: "/sprites/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] }];
  },
};

export default nextConfig;
