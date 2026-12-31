"use client";

import { useEffect } from "react";

import { reportError } from "@/lib/report-error";

/** Shown when the layout itself fails, so it brings its own page and styles. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    void reportError(error);
  }, [error]);
  return (
    <html lang="en">
      <body style={{ colorScheme: "light dark", fontFamily: "system-ui, sans-serif", margin: 0, padding: "20vh 24px", textAlign: "center" }}>
        <title>Something went wrong · Incline</title>
        <h1 style={{ fontSize: 20 }}>Something went wrong</h1>
        <p style={{ fontSize: 14 }}>Your training data is safe. Try again in a moment.</p>
        <button onClick={() => reset()} style={{ fontSize: 14, padding: "8px 20px" }}>
          Try again
        </button>
      </body>
    </html>
  );
}
