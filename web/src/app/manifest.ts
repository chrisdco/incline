import type { MetadataRoute } from "next";

/** Installable PWA: opens standalone on the dashboard. proxy.ts skips .webmanifest/.png, so install works signed out. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Incline",
    short_name: "Incline",
    description: "Review your training: workouts, routines, progress and measurements.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#111113",
    theme_color: "#111113",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      // Full-bleed artwork with the mark well inside the 80% safe zone.
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
