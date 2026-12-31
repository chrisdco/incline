/**
 * From an error page to Sentry. Loaded when it happens, and only in the browser: imported at the top,
 * every page's function carried it. Without a DSN nothing is sent.
 */
export async function reportError(error: Error): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    const sentry = await import("@sentry/nextjs");
    if (!sentry.isInitialized()) sentry.init({ dsn: process.env.NEXT_PUBLIC_SENTRY_DSN });
    sentry.captureException(error);
  } catch {
    // Reporting must never make a broken page worse.
  }
}
