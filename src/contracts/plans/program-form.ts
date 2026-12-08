/**
 * A whole program as an editor submits it (web today): name, description,
 * weeks and the week x day slot grid. Parse and clamp, then diff against the
 * synced user_program_workouts rows so only what changed is written. Slots
 * keep their ids, so the phone updates the same rows (last write wins per row,
 * by updated_at); removed slots become soft deletes it can pull. Bundled
 * (seed) slots round-trip untouched: the web can keep or remove them, not pick
 * one.
 */
export const MAX_PROGRAM_NAME = 60;
export const MAX_PROGRAM_DESCRIPTION = 280;
/** Same cap as the app's plan editor. */
export const PROGRAM_WEEKS = [1, 16] as const;
/** A day can hold a couple of sessions (AM/PM); more is a mistake. */
export const MAX_SLOTS_PER_DAY = 3;

export type ProgramSlotRef = { refType: 'custom'; userTemplateId: string } | { refType: 'seed'; seedTemplateId: number };

export interface ProgramFormSlot {
  /** Existing synced row id; null for a slot added in this edit. */
  id: string | null;
  week: number;
  /** Mon = 1 .. Sun = 7. */
  day: number;
  ref: ProgramSlotRef;
}

export interface ProgramForm {
  name: string;
  description: string;
  weeks: number;
  slots: ProgramFormSlot[];
}

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function text(v: unknown, max: number): string {
  if (typeof v !== 'string') return '';
  return v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

const intIn = (v: unknown, lo: number, hi: number): number | null =>
  typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi ? v : null;

function parseRef(v: unknown): ProgramSlotRef | null {
  if (!isRecord(v)) return null;
  if (v.refType === 'custom' && typeof v.userTemplateId === 'string' && UUID.test(v.userTemplateId)) {
    return { refType: 'custom', userTemplateId: v.userTemplateId };
  }
  const seed = intIn(v.seedTemplateId, 1, Number.MAX_SAFE_INTEGER);
  if (v.refType === 'seed' && seed !== null) return { refType: 'seed', seedTemplateId: seed };
  return null;
}

export function parseProgramForm(raw: unknown): Parsed<ProgramForm> {
  if (!isRecord(raw)) return { ok: false, error: 'Nothing to save.' };
  const name = text(raw.name, MAX_PROGRAM_NAME);
  if (!name) return { ok: false, error: 'Give the program a name.' };
  const weeks = intIn(typeof raw.weeks === 'string' ? Number(raw.weeks) : raw.weeks, PROGRAM_WEEKS[0], PROGRAM_WEEKS[1]);
  if (weeks === null) return { ok: false, error: `A program runs ${PROGRAM_WEEKS[0]} to ${PROGRAM_WEEKS[1]} weeks.` };
  if (!Array.isArray(raw.slots)) return { ok: false, error: 'Nothing to save.' };
  if (raw.slots.length > weeks * 7 * MAX_SLOTS_PER_DAY) return { ok: false, error: 'Too many workouts for this many weeks.' };
  const slots: ProgramFormSlot[] = [];
  const seen = new Set<string>();
  const perDay = new Map<string, number>();
  for (const item of raw.slots) {
    if (!isRecord(item)) return { ok: false, error: 'One workout is malformed.' };
    const ref = parseRef(item.ref);
    if (!ref) return { ok: false, error: 'One workout is missing its routine; remove it and add it again.' };
    const week = intIn(item.week, 1, 99);
    const day = intIn(item.day, 1, 7);
    if (week === null || day === null) return { ok: false, error: 'One workout has no day.' };
    // Slots past the new length are dropped by the caller's diff (shortening a program).
    if (week > weeks) continue;
    const k = `${week}:${day}`;
    const n = (perDay.get(k) ?? 0) + 1;
    if (n > MAX_SLOTS_PER_DAY) return { ok: false, error: `Up to ${MAX_SLOTS_PER_DAY} workouts a day.` };
    perDay.set(k, n);
    const id = typeof item.id === 'string' && UUID.test(item.id) && !seen.has(item.id) ? item.id : null;
    if (id) seen.add(id);
    slots.push({ id, week, day, ref });
  }
  return { ok: true, value: { name, description: text(raw.description, MAX_PROGRAM_DESCRIPTION), weeks, slots } };
}

/** A synced slot as stored (user_program_workouts), the fields the editor owns. */
export interface StoredProgramSlot {
  id: string;
  ref_type: 'custom' | 'seed';
  user_template_id: string | null;
  seed_template_id: number | null;
  week: number;
  day: number;
  sort_order: number;
}

/**
 * What to write: slots that are new or whose routine, day or order changed,
 * and ids that left the program. sort_order counts within a day.
 */
export function diffProgramSlots(
  stored: readonly StoredProgramSlot[],
  next: readonly ProgramFormSlot[],
  newId: () => string,
): { upserts: (StoredProgramSlot & { isNew: boolean })[]; removedIds: string[] } {
  const byId = new Map(stored.map((s) => [s.id, s]));
  const kept = new Set<string>();
  const orderInDay = new Map<string, number>();
  const upserts: (StoredProgramSlot & { isNew: boolean })[] = [];
  const sorted = [...next].sort((a, b) => a.week - b.week || a.day - b.day);
  for (const slot of sorted) {
    const k = `${slot.week}:${slot.day}`;
    const order = orderInDay.get(k) ?? 0;
    orderInDay.set(k, order + 1);
    const prior = slot.id ? byId.get(slot.id) : undefined;
    const write: StoredProgramSlot = {
      id: prior ? prior.id : newId(),
      ref_type: slot.ref.refType,
      user_template_id: slot.ref.refType === 'custom' ? slot.ref.userTemplateId : null,
      seed_template_id: slot.ref.refType === 'seed' ? slot.ref.seedTemplateId : null,
      week: slot.week,
      day: slot.day,
      sort_order: order,
    };
    if (prior) {
      kept.add(prior.id);
      const same =
        prior.ref_type === write.ref_type &&
        (prior.user_template_id ?? null) === write.user_template_id &&
        (prior.seed_template_id ?? null) === write.seed_template_id &&
        prior.week === write.week &&
        prior.day === write.day &&
        prior.sort_order === write.sort_order;
      if (!same) upserts.push({ ...write, isNew: false });
    } else {
      upserts.push({ ...write, isNew: true });
    }
  }
  return { upserts, removedIds: stored.filter((s) => !kept.has(s.id)).map((s) => s.id) };
}

export interface NamedStoredSlot extends StoredProgramSlot {
  name: string;
}

const WEEKDAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * Plans an edit from a caller that sees routines by name (MCP edit_program):
 * `days` replaces every custom slot (null keeps them), bundled (seed) slots
 * stay unless the program gets shorter. Slots that match a stored one (same
 * week, day and routine) keep its id. Returns the form slots for
 * parseProgramForm/diffProgramSlots and plain lines for the user to confirm.
 */
export function planProgramEdit(
  stored: readonly NamedStoredSlot[],
  days: readonly { week: number; day: number; routineId: string; name: string }[] | null,
  weeks: number,
): { slots: ProgramFormSlot[]; changes: string[] } {
  const label = (week: number, day: number) => `Week ${week} ${WEEKDAY[day - 1] ?? day}`;
  const seed = stored.filter((s) => s.ref_type === 'seed');
  const custom = stored.filter((s) => s.ref_type === 'custom');
  const changes: string[] = [];
  const slots: ProgramFormSlot[] = seed.map((s) => ({ id: s.id, week: s.week, day: s.day, ref: { refType: 'seed', seedTemplateId: s.seed_template_id ?? 0 } }));
  if (days === null) {
    for (const s of custom) slots.push({ id: s.id, week: s.week, day: s.day, ref: { refType: 'custom', userTemplateId: s.user_template_id ?? '' } });
  } else {
    const pool = [...custom];
    for (const d of days) {
      const i = pool.findIndex((s) => s.week === d.week && s.day === d.day && s.user_template_id === d.routineId);
      const hit = i >= 0 ? pool.splice(i, 1)[0] : undefined;
      if (!hit) changes.push(`${label(d.week, d.day)}: add ${d.name}`);
      slots.push({ id: hit?.id ?? null, week: d.week, day: d.day, ref: { refType: 'custom', userTemplateId: d.routineId } });
    }
    for (const s of pool) changes.push(`${label(s.week, s.day)}: remove ${s.name}`);
  }
  const cut = slots.filter((s) => s.week > weeks).length;
  if (cut) changes.push(`${cut} ${cut === 1 ? 'workout' : 'workouts'} past week ${weeks} removed`);
  return { slots: slots.filter((s) => s.week <= weeks), changes };
}
