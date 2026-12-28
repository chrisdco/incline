/**
 * The plan calendar with shifting (docs/decisions/PLANS.md §4a), one pure rule
 * for the app, web, MCP and Ask. Works in day numbers (days since the epoch of
 * a calendar date) so every surface gets the same answer whatever its clock:
 * the app passes local dates, the server UTC ones.
 *
 * A plan week is an ordered list of sessions, not seven fixed boxes:
 * - Done workouts are matched to sessions by routine first, then by day.
 * - Within the current week, undone sessions keep their order. A session whose
 *   day has passed moves to the next open day and pushes the ones after it,
 *   one session a day at most. A moved session never lands the day after one
 *   that works the same muscles (48 h, PROGRAMMING §2).
 * - What doesn't fit before the week ends is "won't fit": the week moves on.
 *   Nothing is ever stacked to make it up.
 * - A whole plan week with nothing done pauses the plan: the next calendar
 *   week repeats it, and the end date moves out a week. "Keep dates" turns
 *   that off for plans tied to an event.
 *
 * The only stored state is what a person decided (`PlanAdjustments`): skips,
 * "not today" postpones and the keep-dates choice. Everything else is derived
 * from synced rows, so a coach view can run this on a friend's data.
 */

export const PLAN_ADJUSTMENTS_VERSION = 1;
/** Adjustments older than this many days are dropped on write; they can't affect anything. */
const ADJUST_KEEP_DAYS = 28;

export interface PlanAdjustments {
  v: number;
  /** Session keys ("<week start ymd>#<index>") skipped for their week. */
  skips: string[];
  /** "Not today": a session's earliest day, as a date. */
  postpones: { key: string; to: string }[];
  /** True: a missed week doesn't pause the plan; dates stay fixed. */
  keepDates?: boolean;
  /** "Pick up where I left off": the first paused week (YYYY-MM-DD) of the run it answered. */
  pickedUp?: string;
  /** Sessions to run lighter: same exercises, half the working sets (plan-adapt). */
  light?: string[];
  /** Plan suggestions the person dismissed (plan-adapt ids). */
  dismissed?: string[];
}

export const NO_ADJUSTMENTS: PlanAdjustments = { v: PLAN_ADJUSTMENTS_VERSION, skips: [], postpones: [] };

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const KEY = /^\d{4}-\d{2}-\d{2}#\d{1,2}$/;

/** Parse stored adjustments (kv JSON or the synced jsonb column), dropping anything malformed. */
export function sanitizeAdjustments(raw: unknown): PlanAdjustments {
  const v = typeof raw === 'string' ? safeJson(raw) : raw;
  if (!v || typeof v !== 'object' || Array.isArray(v)) return NO_ADJUSTMENTS;
  const r = v as Record<string, unknown>;
  const skips = Array.isArray(r.skips) ? [...new Set(r.skips.filter((k): k is string => typeof k === 'string' && KEY.test(k)))].slice(0, 60) : [];
  const postpones = Array.isArray(r.postpones)
    ? r.postpones
        .filter((p): p is { key: string; to: string } => !!p && typeof p === 'object' && KEY.test(String((p as { key?: unknown }).key)) && YMD.test(String((p as { to?: unknown }).to)))
        .map((p) => ({ key: p.key, to: p.to }))
        .slice(0, 60)
    : [];
  return {
    v: PLAN_ADJUSTMENTS_VERSION,
    skips,
    postpones,
    ...(r.keepDates === true ? { keepDates: true } : {}),
    ...(typeof r.pickedUp === 'string' && YMD.test(r.pickedUp) ? { pickedUp: r.pickedUp } : {}),
    ...(Array.isArray(r.light) ? nonEmpty('light', [...new Set(r.light.filter((k): k is string => typeof k === 'string' && KEY.test(k)))].slice(0, 60)) : {}),
    ...(Array.isArray(r.dismissed)
      ? nonEmpty('dismissed', [...new Set(r.dismissed.filter((k): k is string => typeof k === 'string' && k.length <= 60))].slice(-30))
      : {}),
  };
}

function nonEmpty<K extends string>(k: K, list: string[]): Partial<Record<K, string[]>> {
  return list.length ? ({ [k]: list } as Record<K, string[]>) : {};
}

/** Run these sessions lighter (on) or back to normal (off). */
export function withLight(a: PlanAdjustments, keys: readonly string[], on: boolean): PlanAdjustments {
  const cur = new Set(a.light ?? []);
  for (const k of keys) (on ? cur.add(k) : cur.delete(k));
  const { light: _drop, ...rest } = a;
  void _drop;
  return cur.size ? { ...rest, light: [...cur] } : rest;
}

/** Hide a plan suggestion (plan-adapt) everywhere. */
export function withDismissed(a: PlanAdjustments, id: string): PlanAdjustments {
  return { ...a, dismissed: [...new Set([...(a.dismissed ?? []), id])].slice(-30) };
}

export function isLight(a: PlanAdjustments | null | undefined, key: string | null | undefined): boolean {
  return !!key && !!a?.light?.includes(key);
}

function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

// ---------- day numbers ----------

const DAY_MS = 86_400_000;

/** Days since the epoch for a calendar date (YYYY-MM-DD). */
export function dayOf(ymd: string): number {
  return Math.floor(Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10)) / DAY_MS);
}

/** Calendar date (YYYY-MM-DD) of a day number. */
export function ymdOfDay(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** Mon = 1 .. Sun = 7 for a day number (day 0 was a Thursday). */
export function weekdayOfDay(day: number): number {
  return (((day + 3) % 7) + 7) % 7 + 1;
}

/** Day number of a local timestamp (the app's calendar). */
export function localDay(ms: number): number {
  const d = new Date(ms);
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS);
}

/** Local midnight ms of a day number (the app's calendar). */
export function localMidnight(day: number): number {
  const d = new Date(day * DAY_MS);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()).getTime();
}

/** Day number of a UTC timestamp (the server's calendar). */
export function utcDay(ms: number): number {
  return Math.floor(ms / DAY_MS);
}

/**
 * The plan's first day from the synced active-plan row (servers). `starts_on`
 * is the calendar date the phone chose; `started_at` is the phone's local
 * midnight as a timestamp, which reads a day early in UTC for anyone east of
 * Greenwich. Trust starts_on when it's within a day of started_at (an older
 * app re-activating leaves a stale one behind).
 */
export function startDayOfRow(row: { started_at: string | null; starts_on?: string | null }): number | null {
  if (!row.started_at) return null;
  const fromTs = utcDay(Date.parse(row.started_at));
  if (!Number.isFinite(fromTs)) return null;
  const on = typeof row.starts_on === 'string' && YMD.test(row.starts_on.slice(0, 10)) ? dayOf(row.starts_on.slice(0, 10)) : null;
  return on !== null && Math.abs(on - fromTs) <= 1 ? on : fromTs;
}

// ---------- input / output ----------

export interface ShiftSlot<Id> {
  week: number;
  /** Mon = 1 .. Sun = 7. */
  day: number;
  routineId: Id | null;
  name: string | null;
}

export interface ShiftWorkout<Id> {
  day: number;
  routineId: Id | null;
  name?: string | null;
}

export interface PlanCalendarInput<Id> {
  /** Day the plan starts (week 1, day 1). May be in the future. */
  startDay: number;
  weeks: number;
  slots: readonly ShiftSlot<Id>[];
  /** Finished workouts on or after startDay, any order. */
  workouts: readonly ShiftWorkout<Id>[];
  today: number;
  adjust?: PlanAdjustments | null;
  /** Primary muscles a routine trains, for the 48 h check. Unknown = no check. */
  muscles?: (routineId: Id) => readonly string[] | undefined;
}

export type SessionStatus = 'done' | 'missed' | 'today' | 'upcoming' | 'skipped' | 'wont_fit';

export interface PlanSession<Id> {
  /** "<week start ymd>#<index>": stable for skips and postpones. */
  key: string;
  week: number;
  index: number;
  /** The day the plan put it on. */
  home: number;
  /** Where it is now: the done day, the shifted day, or the home day; null when skipped or it won't fit. */
  date: number | null;
  status: SessionStatus;
  /** Set when the session runs on a different day than planned. */
  movedFrom: number | null;
  routineIds: Id[];
  name: string | null;
  /** What was logged, when done. */
  did: string | null;
}

export interface PlanCalendar<Id> {
  started: boolean;
  /** Current plan week (1-based); the last week once finished; 1 before the start. */
  week: number;
  totalWeeks: number;
  /** First day of the current plan week (the start day before it begins). */
  weekStart: number;
  /** Last day of the plan, pauses included. */
  endsOn: number;
  finished: boolean;
  /** Calendar weeks the plan was paused, oldest first (their first day). */
  pauses: number[];
  /** Paused weeks in a row right before this one, with nothing done since. */
  away: number;
  /** First day of that run of paused weeks (null when not away). */
  awaySince: number | null;
  /** The person already chose to pick up after this run. */
  pickedUp: boolean;
  /** Every session: past weeks done / missed, this week shifted, later weeks on their home days. */
  sessions: PlanSession<Id>[];
  /** Workouts in the plan window that didn't count toward a session. */
  extra: number;
}

interface WeekSession<Id> {
  index: number;
  offset: number;
  routineIds: Id[];
  name: string | null;
}

function weekSessions<Id>(slots: readonly ShiftSlot<Id>[], week: number, startWeekday: number): WeekSession<Id>[] {
  const byDay = new Map<number, ShiftSlot<Id>[]>();
  for (const s of slots) {
    if (s.week !== week || s.day < 1 || s.day > 7) continue;
    byDay.set(s.day, [...(byDay.get(s.day) ?? []), s]);
  }
  return [...byDay.entries()]
    .map(([day, list]) => {
      const names = [...new Set(list.map((s) => s.name).filter((n): n is string => !!n))];
      return {
        index: 0,
        offset: (day - startWeekday + 7) % 7,
        routineIds: list.map((s) => s.routineId).filter((r): r is Id => r !== null),
        name: names.length ? names.join(' + ') : 'Workout',
      };
    })
    .sort((a, b) => a.offset - b.offset)
    .map((s, i) => ({ ...s, index: i }));
}

const joinDid = (list: readonly ShiftWorkout<unknown>[]): string | null => {
  const names = [...new Set(list.map((w) => w.name).filter((n): n is string => !!n))];
  return names.length ? names.join(' + ') : list.length ? 'Workout' : null;
};

/**
 * Match one week's workouts to its sessions: a workout from a session's
 * routine counts for that session (earliest undone first), then any other
 * workout counts for an undone session planned that same day. The rest are
 * extra. Returns the done day per session index.
 */
function matchWeek<Id>(sessions: readonly WeekSession<Id>[], weekStart: number, workouts: readonly ShiftWorkout<Id>[]) {
  const done = new Map<number, ShiftWorkout<Id>[]>();
  const sorted = [...workouts].sort((a, b) => a.day - b.day);
  const left: ShiftWorkout<Id>[] = [];
  for (const w of sorted) {
    const s = w.routineId === null ? undefined : sessions.find((x) => !done.has(x.index) && x.routineIds.includes(w.routineId as Id));
    if (s) done.set(s.index, [w]);
    else left.push(w);
  }
  let extra = 0;
  for (const w of left) {
    const sameDay = sessions.find((x) => weekStart + x.offset === w.day);
    if (sameDay && !done.has(sameDay.index)) done.set(sameDay.index, [w]);
    else if (sameDay && done.get(sameDay.index)?.[0]?.day === w.day) done.get(sameDay.index)!.push(w);
    else extra++;
  }
  return { done, extra };
}

export function planCalendar<Id>(input: PlanCalendarInput<Id>): PlanCalendar<Id> {
  const weeks = Math.max(1, Math.floor(input.weeks));
  const start = input.startDay;
  const today = input.today;
  const adjust = input.adjust ?? NO_ADJUSTMENTS;
  const startWeekday = weekdayOfDay(start);
  const skips = new Set(adjust.skips);
  const postponed = new Map(adjust.postpones.map((p) => [p.key, dayOf(p.to)]));
  const workouts = input.workouts.filter((w) => w.day >= start).sort((a, b) => a.day - b.day);
  const inRange = (from: number, to: number) => workouts.filter((w) => w.day >= from && w.day < to);

  const sessions: PlanSession<Id>[] = [];
  const pauses: number[] = [];
  let extra = 0;
  let planWeek = 1;
  const currentCal = today >= start ? Math.floor((today - start) / 7) : -1;

  // Completed calendar weeks: done / missed, or a pause when nothing was done.
  for (let c = 0; c < currentCal && planWeek <= weeks; c++) {
    const ws = start + c * 7;
    const list = weekSessions(input.slots, planWeek, startWeekday);
    const logged = inRange(ws, ws + 7);
    const m = matchWeek(list, ws, logged);
    if (list.length && m.done.size === 0 && !adjust.keepDates) {
      pauses.push(ws);
      extra += logged.length;
      continue;
    }
    extra += m.extra;
    for (const s of list) {
      const d = m.done.get(s.index);
      const home = ws + s.offset;
      const key = `${ymdOfDay(ws)}#${s.index}`;
      sessions.push({
        key,
        week: planWeek,
        index: s.index,
        home,
        date: d ? d[0]!.day : skips.has(key) ? null : home,
        status: d ? 'done' : skips.has(key) ? 'skipped' : 'missed',
        movedFrom: d && d[0]!.day !== home ? home : null,
        routineIds: s.routineIds,
        name: s.name,
        did: d ? joinDid(d) : null,
      });
    }
    planWeek++;
  }

  let away = 0;
  for (let i = pauses.length - 1; i >= 0; i--) {
    if (pauses[i] === start + (currentCal - 1 - away) * 7) away++;
    else break;
  }

  const finished = planWeek > weeks;
  const endsOn = start + (weeks + pauses.length) * 7 - 1;

  if (!finished && currentCal >= 0) {
    // This week: matched, then the rest in order from today.
    const ws = start + currentCal * 7;
    const we = ws + 7;
    const list = weekSessions(input.slots, planWeek, startWeekday);
    const logged = inRange(ws, Math.min(we, today + 1));
    const m = matchWeek(list, ws, logged);
    extra += m.extra;
    if (m.done.size) away = 0;
    const trainedDays = new Set(logged.map((w) => w.day));
    const musclesOf = (ids: readonly Id[]) => {
      if (!input.muscles) return null;
      const out = new Set<string>();
      for (const id of ids) for (const mu of input.muscles(id) ?? []) out.add(mu);
      return out.size ? out : null;
    };
    const onDay = new Map<number, Set<string> | null>();
    for (const s of list) {
      const d = m.done.get(s.index);
      if (d) onDay.set(d[0]!.day, musclesOf(s.routineIds));
    }
    const overlaps = (a: Set<string> | null, b: Set<string> | null | undefined) => !!a && !!b && [...a].some((x) => b.has(x));

    let lastPlaced = -Infinity;
    let prevMoved = false;
    for (const s of list) {
      const home = ws + s.offset;
      const key = `${ymdOfDay(ws)}#${s.index}`;
      const base = { key, week: planWeek, index: s.index, home, routineIds: s.routineIds, name: s.name };
      const d = m.done.get(s.index);
      if (d) {
        sessions.push({ ...base, date: d[0]!.day, status: 'done', movedFrom: d[0]!.day !== home ? home : null, did: joinDid(d) });
        continue;
      }
      if (skips.has(key)) {
        sessions.push({ ...base, date: null, status: 'skipped', movedFrom: null, did: null });
        continue;
      }
      const mine = musclesOf(s.routineIds);
      let date = Math.max(postponed.get(key) ?? home, today, lastPlaced + 1);
      for (let guard = 0; guard < 7 && date < we; guard++) {
        if (trainedDays.has(date)) { date++; continue; }
        const moved = date !== home;
        if ((moved || prevMoved) && overlaps(mine, onDay.get(date - 1))) { date++; continue; }
        break;
      }
      if (date >= we) {
        sessions.push({ ...base, date: null, status: 'wont_fit', movedFrom: null, did: null });
        continue;
      }
      onDay.set(date, mine);
      lastPlaced = date;
      prevMoved = date !== home;
      sessions.push({ ...base, date, status: date === today ? 'today' : 'upcoming', movedFrom: prevMoved ? home : null, did: null });
    }
  }

  // Later weeks (or all of them before the start): on their home days.
  const firstFuture = currentCal < 0 ? 1 : planWeek + (finished ? 0 : 1);
  const firstFutureCal = currentCal < 0 ? 0 : currentCal + 1;
  for (let k = firstFuture; k <= weeks; k++) {
    const ws = start + (firstFutureCal + (k - firstFuture)) * 7;
    for (const s of weekSessions(input.slots, k, startWeekday)) {
      const home = ws + s.offset;
      sessions.push({ key: `${ymdOfDay(ws)}#${s.index}`, week: k, index: s.index, home, date: home, status: 'upcoming', movedFrom: null, routineIds: s.routineIds, name: s.name, did: null });
    }
  }

  const week = finished ? weeks : planWeek;
  const weekStart = currentCal < 0 ? start : finished ? start + (weeks + pauses.length - 1) * 7 : start + currentCal * 7;
  const awayNow = finished ? 0 : away;
  const awaySince = awayNow ? start + (currentCal - awayNow) * 7 : null;
  const pickedUp = awaySince !== null && adjust.pickedUp === ymdOfDay(awaySince);
  return { started: currentCal >= 0, week, totalWeeks: weeks, weekStart, endsOn, finished, pauses, away: awayNow, awaySince, pickedUp, sessions, extra };
}

// ---------- reads on the calendar ----------

/** Today's session (scheduled or already done today), if any. */
export function todaySession<Id>(cal: PlanCalendar<Id>, today: number): PlanSession<Id> | null {
  return cal.sessions.find((s) => s.date === today && (s.status === 'today' || s.status === 'done')) ?? null;
}

/** The next session after today that's still to do. */
export function nextSession<Id>(cal: PlanCalendar<Id>, today: number): PlanSession<Id> | null {
  return cal.sessions.find((s) => s.status === 'upcoming' && s.date !== null && s.date > today) ?? null;
}

/** Sessions of the current plan week, in order. */
export function currentWeekSessions<Id>(cal: PlanCalendar<Id>): PlanSession<Id>[] {
  if (!cal.started || cal.finished) return [];
  return cal.sessions.filter((s) => s.home >= cal.weekStart && s.home < cal.weekStart + 7);
}

// ---------- adjustments (what a person decides) ----------

function prune(a: PlanAdjustments, today: number): PlanAdjustments {
  const keep = (key: string) => dayOf(key.slice(0, 10)) >= today - ADJUST_KEEP_DAYS;
  return { ...a, skips: a.skips.filter(keep), postpones: a.postpones.filter((p) => keep(p.key)) };
}

/** Skip a session for its week (Undo = the previous value). */
export function withSkip(a: PlanAdjustments, key: string, today: number): PlanAdjustments {
  const next = prune(a, today);
  return { ...next, skips: [...new Set([...next.skips, key])], postpones: next.postpones.filter((p) => p.key !== key) };
}

/** "Not today": the session's earliest day becomes tomorrow; the rest shift behind it. */
export function withPostpone(a: PlanAdjustments, key: string, today: number): PlanAdjustments {
  const next = prune(a, today);
  return { ...next, skips: next.skips.filter((k) => k !== key), postpones: [...next.postpones.filter((p) => p.key !== key), { key, to: ymdOfDay(today + 1) }] };
}

/** Put a skipped or postponed session back on its planned day. */
export function withRestore(a: PlanAdjustments, key: string, today: number): PlanAdjustments {
  const next = prune(a, today);
  return { ...next, skips: next.skips.filter((k) => k !== key), postpones: next.postpones.filter((p) => p.key !== key) };
}

/** "Pick up where I left off": hides the away offer for this run of paused weeks. */
export function withPickUp(a: PlanAdjustments, awaySince: number): PlanAdjustments {
  return { ...a, pickedUp: ymdOfDay(awaySince) };
}

export function withKeepDates(a: PlanAdjustments, keepDates: boolean): PlanAdjustments {
  const { keepDates: _drop, ...rest } = a;
  return keepDates ? { ...rest, keepDates: true } : rest;
}

// ---------- copy ----------

const WEEKDAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function weekdayLabel(day: number): string {
  return WEEKDAY[weekdayOfDay(day) - 1]!;
}

/** "moved from Mon", for a session not on its planned day. */
export function movedLabel(s: Pick<PlanSession<unknown>, 'movedFrom'>): string | null {
  return s.movedFrom === null ? null : `moved from ${weekdayLabel(s.movedFrom)}`;
}

/**
 * The returning-after-a-break offer (PLANS.md §7): two or more weeks away.
 * Strength holds for about 4 weeks off (Bosquet 2013), so only longer gaps
 * suggest starting lighter.
 */
export function awayOffer(cal: Pick<PlanCalendar<unknown>, 'away' | 'week' | 'finished' | 'pickedUp'>): { weeks: number; text: string; lighter: boolean } | null {
  if (cal.finished || cal.away < 2 || cal.pickedUp) return null;
  const lighter = cal.away >= 4;
  return {
    weeks: cal.away,
    lighter,
    text: `${cal.away} weeks away. Pick up at week ${cal.week}, or restart from the beginning.${lighter ? ' After a month off, start about 10% lighter than your last weights.' : ''}`,
  };
}
