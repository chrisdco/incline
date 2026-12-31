/** From an error page to Sentry. Loaded when it happens, and only in the browser: imported at the top, every page's function carried it. */
export function reportError(error: Error): void {
  if (typeof window !== "undefined") void import("@sentry/nextjs").then((sentry) => sentry.captureException(error), () => undefined);
}
