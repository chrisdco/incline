import { headers } from "next/headers";

/** Local calendar date for the viewer (Vercel sends the IP's timezone; UTC otherwise). */
export async function localToday(): Promise<{ ymd: string; weekdayMon1: number; tz: string }> {
  let tz = (await headers()).get("x-vercel-ip-timezone") || "UTC";
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", weekday: "short" }).formatToParts(new Date());
  } catch {
    tz = "UTC";
    parts = new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", year: "numeric", month: "2-digit", day: "2-digit", weekday: "short" }).formatToParts(new Date());
  }
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const weekdayMon1 = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(get("weekday")) + 1 || 1;
  return { ymd: `${get("year")}-${get("month")}-${get("day")}`, weekdayMon1, tz };
}

export function ymdIn(tz: string, iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

/** "today", "yesterday", "3 days ago", then the date, counted in the viewer's own days. */
export function daysAgo(tz: string, iso: string, now = Date.now()): string {
  const day = (at: string | number) => Date.parse(ymdIn(tz, new Date(at).toISOString()));
  const n = Math.round((day(now) - day(iso)) / 86_400_000);
  if (n <= 0) return "today";
  if (n === 1) return "yesterday";
  return n < 14 ? `${n} days ago` : new Intl.DateTimeFormat("en", { day: "numeric", month: "short", timeZone: tz }).format(new Date(iso));
}

/** Reads calendar dates (YYYY-MM-DD) in one zone; made once for many rows. */
export function ymdReader(tz: string): (at: string | number) => string {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
  return (at) => day.format(new Date(at));
}

/**
 * Milliseconds to add to a UTC timestamp so its UTC calendar day is the
 * viewer's local day. The plan contracts count days on the server's clock
 * (UTC), so shifting every timestamp by this gives the viewer's calendar.
 */
export function zoneOffsetMs(tz: string, at = Date.now()): number {
  try {
    const d = new Date(at);
    const local = new Date(d.toLocaleString("en-US", { timeZone: tz }));
    const utc = new Date(d.toLocaleString("en-US", { timeZone: "UTC" }));
    return local.getTime() - utc.getTime();
  } catch {
    return 0;
  }
}
