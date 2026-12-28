/**
 * Runs one made-up history on 2-3 phones and one server, reconnects everybody,
 * and checks what must always hold. See docs/decisions/SYNC-MERGE.md.
 */
import { createRng, type Rng } from './rng';
import { Phone, type App, type Fault, type PhoneName } from './phone';
import { DERIVED, phonePicture, serverPicture, visible, type Picture } from './rows';
import type { SimServer } from './server';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** One line of a history. `r` picks the target among what that phone can see. */
export interface Step {
  phone: PhoneName;
  do: string;
  r: number;
  /** Time that passes first. 0 = the same millisecond as the step before. */
  wait: number;
  fault?: Fault | null;
  meanwhile?: Step[];
  skew?: number;
}

export interface History {
  phones: PhoneName[];
  steps: Step[];
}

export interface Problem {
  rule: string;
  detail: string;
}

export interface Outcome {
  problems: Problem[];
  story: string[];
}

type Act = (app: App, db: Phone['db'], step: Step, fresh: () => number) => Promise<string | null>;

async function pick<T>(db: Phone['db'], r: number, sql: string): Promise<T | null> {
  const rows = await db.getAllAsync<T>(sql);
  return rows.length ? rows[Math.floor(r * rows.length)] : null;
}
type Named = { id: number; name: string; uuid: string };
const ROUTINES = 'SELECT id, name, uuid FROM workout_templates WHERE is_custom = 1 AND deleted_at IS NULL ORDER BY uuid';
const ROUTINE_ROWS = `SELECT c.id, t.name, e.name AS ex FROM template_exercises c JOIN workout_templates t ON t.id = c.template_id JOIN exercises e ON e.id = c.exercise_id
  WHERE t.is_custom = 1 AND t.deleted_at IS NULL AND c.deleted_at IS NULL ORDER BY c.uuid`;
const EXERCISES = 'SELECT id, name, uuid FROM exercises WHERE deleted_at IS NULL ORDER BY is_custom DESC, uuid';
const LOGS = 'SELECT id, name, uuid FROM workout_logs WHERE deleted_at IS NULL ORDER BY uuid';
const OPEN_LOGS = 'SELECT id, name, uuid FROM workout_logs WHERE deleted_at IS NULL AND ended_at IS NULL ORDER BY uuid';
const SETS = `SELECT s.id, w.name, s.weight, s.reps FROM set_entries s JOIN workout_logs w ON w.id = s.workout_log_id
  WHERE s.deleted_at IS NULL AND w.deleted_at IS NULL ORDER BY s.uuid`;
type SetPick = { id: number; name: string; weight: number; reps: number };
const GYMS = 'SELECT id, name, uuid, unit, bar_weight AS bar, plates FROM gyms WHERE deleted_at IS NULL ORDER BY uuid';
type GymPick = Named & { unit: 'metric' | 'imperial'; bar: number; plates: string };

const PLANS = 'SELECT id, name, uuid FROM programs WHERE is_custom = 1 AND deleted_at IS NULL ORDER BY uuid';
const FACTS = 'SELECT id, text AS name, uuid FROM coach_memory WHERE deleted_at IS NULL ORDER BY uuid';

/** Every value typed is new, so a lost or revived one is recognisable. */
const ACTIONS: Record<string, { weight: number; run: Act }> = {
  renameRoutine: { weight: 5, run: async (app, db, s, n) => {
    const t = await pick<Named>(db, s.r, ROUTINES); if (!t) return null;
    const name = `Routine ${n()}`; await app.templates.updateTemplate(t.id, { name });
    return `renames routine "${t.name}" to "${name}"`;
  } },
  describeRoutine: { weight: 5, run: async (app, db, s, n) => {
    const t = await pick<Named>(db, s.r, ROUTINES); if (!t) return null;
    const description = `note ${n()}`; await app.templates.updateTemplate(t.id, { description });
    return `writes "${description}" on routine "${t.name}"`;
  } },
  noteInRoutine: { weight: 3, run: async (app, db, s, n) => {
    const t = await pick<{ id: number; name: string; ex: string }>(db, s.r, ROUTINE_ROWS); if (!t) return null;
    const notes = `cue ${n()}`; await app.templates.updateTemplateExercise(t.id, { notes });
    return `writes "${notes}" on ${t.ex} in "${t.name}"`;
  } },
  restInRoutine: { weight: 3, run: async (app, db, s, n) => {
    const t = await pick<{ id: number; name: string; ex: string }>(db, s.r, ROUTINE_ROWS); if (!t) return null;
    const restSeconds = 100 + n(); await app.templates.updateTemplateExercise(t.id, { restSeconds });
    return `sets rest to ${restSeconds}s for ${t.ex} in "${t.name}"`;
  } },
  addToRoutine: { weight: 2, run: async (app, db, s) => {
    const t = await pick<Named>(db, s.r, ROUTINES); const e = await pick<Named>(db, (s.r * 7) % 1, EXERCISES); if (!t || !e) return null;
    await app.templates.addExerciseToTemplate(t.id, e.id, 3, 8, 12, 90);
    return `adds ${e.name} to "${t.name}"`;
  } },
  removeFromRoutine: { weight: 1, run: async (app, db, s) => {
    const t = await pick<{ id: number; name: string; ex: string }>(db, s.r, ROUTINE_ROWS); if (!t) return null;
    await app.templates.removeTemplateExercise(t.id);
    return `removes ${t.ex} from "${t.name}"`;
  } },
  newRoutine: { weight: 1, run: async (app, _db, _s, n) => {
    const name = `Routine ${n()}`; await app.templates.createTemplate(name, '', 'intermediate');
    return `makes routine "${name}"`;
  } },
  deleteRoutine: { weight: 1, run: async (app, db, s) => {
    const t = await pick<Named>(db, s.r, ROUTINES); if (!t) return null;
    await app.templates.deleteTemplate(t.id);
    return `deletes routine "${t.name}"`;
  } },
  startWorkout: { weight: 3, run: async (app, db, s, n) => {
    const t = await pick<Named>(db, s.r, ROUTINES);
    const name = `Workout ${n()}`; await app.sessions.startWorkout(t?.id ?? null, name);
    return `starts "${name}"${t ? ` from "${t.name}"` : ''}`;
  } },
  logSet: { weight: 5, run: async (app, db, s, n) => {
    const w = await pick<Named>(db, s.r, LOGS); const e = await pick<Named>(db, (s.r * 7) % 1, EXERCISES); if (!w || !e) return null;
    const id = await app.sessions.addSet(w.id, e.id);
    const weight = n(); await app.sessions.updateSet(id, { weight, reps: 5, completed: true });
    return `logs a set of ${e.name}, ${weight} kg, in "${w.name}"`;
  } },
  setWeight: { weight: 4, run: async (app, db, s, n) => {
    const t = await pick<SetPick>(db, s.r, SETS); if (!t) return null;
    const weight = n(); await app.sessions.updateSet(t.id, { weight });
    return `changes a set in "${t.name}" from ${t.weight} kg to ${weight} kg`;
  } },
  setReps: { weight: 4, run: async (app, db, s, n) => {
    const t = await pick<SetPick>(db, s.r, SETS); if (!t) return null;
    const reps = n(); await app.sessions.updateSet(t.id, { reps });
    return `changes the ${t.weight} kg set in "${t.name}" from ${t.reps} to ${reps} reps`;
  } },
  removeSet: { weight: 2, run: async (app, db, s) => {
    const t = await pick<SetPick>(db, s.r, SETS); if (!t) return null;
    await app.sessions.removeSet(t.id);
    return `removes the ${t.weight} kg set from "${t.name}"`;
  } },
  undoRemoveSet: { weight: 1, run: async (app, db, s) => {
    const t = await pick<SetPick>(db, s.r, SETS.replace('s.deleted_at IS NULL', 's.deleted_at IS NOT NULL')); if (!t) return null;
    await app.sessions.restoreSet(t.id);
    return `puts back the ${t.weight} kg set in "${t.name}"`;
  } },
  workoutNotes: { weight: 5, run: async (app, db, s, n) => {
    const t = await pick<Named>(db, s.r, LOGS); if (!t) return null;
    const notes = `felt ${n()}`; await app.sessions.updateWorkoutNotes(t.id, notes);
    return `writes "${notes}" on "${t.name}"`;
  } },
  workoutGym: { weight: 2, run: async (app, db, s) => {
    const t = await pick<Named>(db, s.r, LOGS); const g = await pick<Named>(db, (s.r * 7) % 1, GYMS); if (!t || !g) return null;
    await app.sessions.setWorkoutGym(t.id, g.uuid);
    return `says "${t.name}" was at ${g.name}`;
  } },
  finishWorkout: { weight: 3, run: async (app, db, s) => {
    const t = await pick<Named>(db, s.r, OPEN_LOGS); if (!t) return null;
    await app.sessions.finishWorkout(t.id);
    return `finishes "${t.name}"`;
  } },
  deleteWorkout: { weight: 1, run: async (app, db, s) => {
    const t = await pick<Named>(db, s.r, LOGS); if (!t) return null;
    await app.sessions.deleteWorkout(t.id);
    return `deletes "${t.name}"`;
  } },
  deleteOpenWorkout: { weight: 1, run: async (app, db, s) => {
    const t = await pick<Named>(db, s.r, OPEN_LOGS); if (!t) return null;
    await app.sessions.deleteWorkout(t.id);
    return `deletes "${t.name}", which it sees as open`;
  } },
  logOpenSet: { weight: 1, run: async (app, db, s, n) => {
    const w = await pick<Named>(db, s.r, OPEN_LOGS); if (!w) return null;
    const weight = n(); await app.sessions.updateSet(await app.sessions.addSet(w.id, 1), { weight, reps: 5, completed: true });
    return `logs a set of ${weight} kg in "${w.name}"`;
  } },
  renameGym: { weight: 3, run: async (app, db, s, n) => {
    const g = await pick<GymPick>(db, s.r, GYMS); if (!g) return null;
    const name = `Gym ${n()}`; await app.gyms.updateGym(g.uuid, { name, unit: g.unit, barWeight: g.bar, plates: JSON.parse(g.plates) as number[] });
    return `renames ${g.name} to ${name}`;
  } },
  gymBar: { weight: 3, run: async (app, db, s, n) => {
    const g = await pick<GymPick>(db, s.r, GYMS); if (!g) return null;
    const barWeight = n(); await app.gyms.updateGym(g.uuid, { name: g.name, unit: g.unit, barWeight, plates: JSON.parse(g.plates) as number[] });
    return `sets the bar at ${g.name} to ${barWeight} kg`;
  } },
  deleteGym: { weight: 1, run: async (app, db, s) => {
    const g = await pick<GymPick>(db, s.r, GYMS); if (!g) return null;
    await app.gyms.deleteGym(g.uuid);
    return `deletes ${g.name}`;
  } },
  weighIn: { weight: 2, run: async (app, _db, _s, n) => {
    const kg = n(); await app.bodyweight.addBodyweightEntry(kg, 'kg');
    return `logs body weight ${kg} kg`;
  } },
  deleteWeighIn: { weight: 1, run: async (app, db, s) => {
    const b = await pick<{ id: number; weight: number }>(db, s.r, 'SELECT id, weight FROM bodyweight_entries WHERE deleted_at IS NULL ORDER BY uuid'); if (!b) return null;
    await app.bodyweight.deleteBodyweightEntry(b.id);
    return `deletes body weight ${b.weight} kg`;
  } },
  newExercise: { weight: 1, run: async (app, _db, _s, n) => {
    const name = `Move ${n()}`; await app.exercises.createCustomExercise({ name, primaryMuscle: 'back', movementPattern: 'pull' as never, equipment: 'cable', category: 'strength' as never });
    return `makes exercise "${name}"`;
  } },
  deleteExercise: { weight: 1, run: async (app, db, s) => {
    const e = await pick<Named>(db, s.r, 'SELECT id, name, uuid FROM exercises WHERE is_custom = 1 AND deleted_at IS NULL ORDER BY uuid'); if (!e) return null;
    await app.exercises.deleteCustomExercise(e.id);
    return `deletes exercise "${e.name}"`;
  } },
  renamePlan: { weight: 3, run: async (app, db, s, n) => {
    const p = await pick<Named>(db, s.r, PLANS); if (!p) return null;
    const name = `Plan ${n()}`; await app.programs.updateProgram(p.id, { name });
    return `renames plan "${p.name}" to "${name}"`;
  } },
  describePlan: { weight: 2, run: async (app, db, s, n) => {
    const p = await pick<Named>(db, s.r, PLANS); if (!p) return null;
    const description = `aim ${n()}`; await app.programs.updateProgram(p.id, { description });
    return `writes "${description}" on plan "${p.name}"`;
  } },
  planDay: { weight: 2, run: async (app, db, s) => {
    const p = await pick<Named>(db, s.r, PLANS); const t = await pick<Named>(db, (s.r * 7) % 1, ROUTINES); if (!p || !t) return null;
    const day = 1 + (Math.floor(s.r * 1000) % 3); await app.programs.setProgramDay(p.id, 1, day, t.id);
    return `puts "${t.name}" on day ${day} of plan "${p.name}"`;
  } },
  clearPlanDay: { weight: 1, run: async (app, db, s) => {
    const p = await pick<Named>(db, s.r, PLANS); if (!p) return null;
    await app.programs.clearProgramDay(p.id, 1, 1);
    return `clears day 1 of plan "${p.name}"`;
  } },
  startPlan: { weight: 2, run: async (app, db, s, n) => {
    const p = await pick<Named>(db, s.r, PLANS); if (!p) return null;
    const days = n(); await app.programs.setActiveProgram(p.id, Date.UTC(2026, 5, 1) + days * DAY);
    return `starts plan "${p.name}", ${days} days from now`;
  } },
  stopPlan: { weight: 1, run: async (app) => {
    if (!(await app.programs.getActiveProgramState())) return null;
    await app.programs.clearActiveProgram();
    return 'stops the running plan';
  } },
  newPlan: { weight: 1, run: async (app, _db, _s, n) => {
    const name = `Plan ${n()}`; await app.programs.createProgram(name, '');
    return `makes plan "${name}"`;
  } },
  deletePlan: { weight: 1, run: async (app, db, s) => {
    const p = await pick<Named>(db, s.r, PLANS); if (!p) return null;
    await app.programs.deleteProgram(p.id);
    return `deletes plan "${p.name}"`;
  } },
  newFact: { weight: 1, run: async (app, _db, _s, n) => {
    const text = `Fact ${n()}`; await app.memory.saveMemoryFact({ kind: 'other', text, source: 'user', status: 'confirmed' });
    return `asks Ask to remember "${text}"`;
  } },
  editFact: { weight: 2, run: async (app, db, s, n) => {
    const f = await pick<Named>(db, s.r, FACTS); if (!f) return null;
    const text = `Fact ${n()}`; await app.memory.updateMemoryFact(f.uuid, { text });
    return `changes "${f.name}" to "${text}"`;
  } },
  forgetFact: { weight: 1, run: async (app, db, s) => {
    const f = await pick<Named>(db, s.r, FACTS); if (!f) return null;
    await app.memory.forgetMemoryFact(f.uuid);
    return `forgets "${f.name}"`;
  } },
  profileName: { weight: 2, run: async (app, _db, _s, n) => {
    const name = `Person ${n()}`; await app.profile.saveProfile({ name });
    return `changes the profile name to "${name}"`;
  } },
  profileBio: { weight: 2, run: async (app, _db, _s, n) => {
    const bio = `bio ${n()}`; await app.profile.saveProfile({ bio });
    return `changes the profile bio to "${bio}"`;
  } },
};
const ACTION_BAG = Object.entries(ACTIONS).flatMap(([name, a]) => Array<string>(a.weight).fill(name));

const WAITS = [0, 0, 0, 1, 3 * SECOND, 40 * SECOND, 5 * MINUTE, 2 * HOUR];
const SKEWS = [0, 0, 2 * MINUTE, -2 * MINUTE, 3 * HOUR, -5 * HOUR, 2 * DAY, -3 * DAY];

function randomFault(rng: Rng): Fault | null {
  if (rng.chance(0.35)) return null;
  const n = rng.int(5);
  return rng.pick<Fault>([
    { kind: 'request-lost', n }, { kind: 'reply-lost', n }, { kind: 'reply-lost', n }, { kind: 'sent-twice', n }, { kind: 'late-duplicate', n },
    { kind: 'half-batch', n }, { kind: 'row-refused', n }, { kind: 'download-fails', n: rng.int(16) }, { kind: 'killed', n: rng.int(30) },
    { kind: 'meanwhile', n, where: 'upload' }, { kind: 'meanwhile', n: 0, where: 'download' }, { kind: 'meanwhile', n: 0, where: 'download' },
  ]);
}

export function makeHistory(seed: number): History {
  const rng = createRng(seed);
  const phones: PhoneName[] = rng.chance(0.4) ? ['A', 'B', 'C'] : ['A', 'B'];
  const edit = (phone = rng.pick(phones)): Step => ({ phone, do: rng.pick(ACTION_BAG), r: rng.next(), wait: rng.pick(WAITS) });
  const steps: Step[] = [];
  const count = 6 + rng.int(16);
  for (let i = 0; i < count; i++) {
    const roll = rng.next();
    const phone = rng.pick(phones);
    if (roll < 0.1) steps.push({ phone, do: 'clock', r: 0, wait: 0, skew: rng.pick(SKEWS) });
    else if (roll < 0.36) {
      const fault = randomFault(rng);
      const step: Step = { phone, do: 'sync', r: 0, wait: rng.pick(WAITS), fault };
      if (fault?.kind === 'meanwhile') {
        step.meanwhile = [edit()];
        const other = phones.filter((p) => p !== phone);
        if (rng.chance(0.5)) step.meanwhile.push({ phone: rng.pick(other), do: 'sync', r: 0, wait: 0 });
      }
      steps.push(step);
    } else if (roll < 0.4) steps.push({ phone, do: 'lateDelivery', r: 0, wait: 0 });
    else steps.push(edit(phone));
  }
  return { phones, steps };
}

const FAULT_TEXT: Record<Fault['kind'], (n: number) => string> = {
  'request-lost': (n) => `upload ${n + 1} never reaches the server`,
  'reply-lost': (n) => `the server saves upload ${n + 1} but the answer is lost`,
  'sent-twice': (n) => `upload ${n + 1} arrives twice`,
  'late-duplicate': (n) => `a copy of upload ${n + 1} is still on its way`,
  'half-batch': (n) => `only the first half of upload ${n + 1} is handled`,
  'row-refused': (n) => `the server refuses one row of upload ${n + 1}`,
  'download-fails': (n) => `download ${n + 1} fails`,
  killed: (n) => `the app is killed after ${n} writes`,
  meanwhile: () => 'meanwhile',
};

function duration(ms: number): string {
  const abs = Math.abs(ms);
  return abs >= DAY ? `${abs / DAY} days` : abs >= HOUR ? `${abs / HOUR} hours` : `${abs / MINUTE} minutes`;
}

interface Edit { phone: PhoneName; value: string; before: string | null }

export class World {
  private time = 0;
  private counter = 0;
  private server!: SimServer;
  private phones = new Map<PhoneName, Phone>();
  private story: string[] = [];
  private edits = new Map<string, Edit[]>();
  /** Who deleted or put back each row, in order. */
  private lives = new Map<string, { phone: PhoneName; deleted: boolean }[]>();
  private mergesFields = true;

  static async create(): Promise<World> {
    const w = new World();
    const env = { trueNow: () => w.time, server: () => w.server };
    for (const name of ['A', 'B', 'C'] as const) w.phones.set(name, await Phone.boot(name, env));
    return w;
  }

  close(): void {
    for (const p of this.phones.values()) p.shutdown();
  }

  /** `fields` false: a server that can't merge fields. Overlapping edits and deletes may lose there, as they always did. */
  async run(history: History, server: SimServer, opts: { fields: boolean } = { fields: true }): Promise<Outcome> {
    this.server = server;
    this.mergesFields = opts.fields;
    this.time = Date.UTC(2026, 5, 1, 9);
    this.counter = 0;
    this.story = [];
    this.edits.clear();
    this.lives.clear();
    await server.reset();
    const phones = history.phones.map((n) => this.phones.get(n)!);
    for (const p of phones) await p.wipe();
    await this.setUp(phones);
    for (const step of history.steps) await this.step(step);

    const problems = await this.reconnect(phones);
    return { problems, story: this.story };
  }

  /** Finished workouts that came back after a delete, in the last history. */
  keptLastRun = 0;

  /** Something for everybody to edit: a routine, a workout, a gym, an own exercise. */
  private async setUp(phones: Phone[]): Promise<void> {
    const a = phones[0];
    await this.watch(a, () => a.as(async (app) => {
      await app.profile.saveProfile({ name: 'Person' });
      const own = await app.exercises.createCustomExercise({ name: 'Own row', primaryMuscle: 'back', movementPattern: 'pull' as never, equipment: 'cable', category: 'strength' as never });
      const push = await app.templates.createTemplate('Push', '', 'intermediate');
      await app.templates.addExerciseToTemplate(push, 1, 2, 5, 8, 120);
      await app.templates.addExerciseToTemplate(push, own, 2, 5, 8, 120);
      await app.gyms.createGym({ name: 'Home', unit: 'metric', barWeight: 20, plates: [20, 10] });
      const plan = await app.programs.createProgram('Block', '');
      await app.programs.setProgramDay(plan, 1, 1, push);
      await app.memory.saveMemoryFact({ kind: 'other', text: 'Bad knee', source: 'user', status: 'confirmed' });
      const log = await app.sessions.startWorkout(push, 'Monday');
      for (const s of await a.db.getAllAsync<{ id: number }>('SELECT id FROM set_entries ORDER BY id LIMIT 3')) {
        await app.sessions.updateSet(s.id, { weight: 60, reps: 5, completed: true });
      }
      this.time += HOUR;
      await app.sessions.finishWorkout(log);
      return null;
    }));
    for (const p of [...phones, ...phones]) {
      if (!(await p.sync())) throw new Error('set-up sync failed');
    }
    this.time += MINUTE;
  }

  private async step(s: Step): Promise<void> {
    const phone = this.phones.get(s.phone)!;
    this.time += s.wait;
    const say = (text: string) => this.story.push(`phone ${s.phone} ${text}`);
    if (s.do === 'clock') {
      phone.skew = s.skew ?? 0;
      say(phone.skew === 0 ? 'has the right time' : `has a clock ${duration(phone.skew)} ${phone.skew > 0 ? 'fast' : 'slow'}`);
      return;
    }
    if (s.do === 'lateDelivery') {
      for (const u of phone.lateUploads.splice(0)) {
        say(`has an old copy of its ${u.table} upload arrive only now`);
        await this.server.push(u.table, u.ops);
      }
      return;
    }
    if (s.do === 'sync') {
      const f = s.fault;
      say(f ? `goes online and syncs; ${FAULT_TEXT[f.kind](f.n)}${f.kind === 'meanwhile' ? ` (during the ${f.where}):` : ''}` : 'goes online and syncs');
      await phone.sync(f ?? null, s.meanwhile ? async () => { for (const m of s.meanwhile!) await this.step(m); } : null);
      return;
    }
    const text = await this.watch(phone, () => phone.as((app) => ACTIONS[s.do].run(app, phone.db, s, () => ++this.counter)));
    if (text) say(text);
  }

  /** Learns what a person changed from the phone's data before and after. */
  private async watch(phone: Phone, act: () => Promise<string | null>): Promise<string | null> {
    if (this.counter === 0) this.counter = 100;
    const before = await phonePicture(phone.db);
    const text = await act();
    for (const [key, item] of await phonePicture(phone.db)) {
      const old = before.get(key);
      if ((old?.deleted ?? false) !== item.deleted) {
        this.lives.set(key, [...(this.lives.get(key) ?? []), { phone: phone.name, deleted: item.deleted }]);
      }
      for (const [field, value] of Object.entries(item.fields)) {
        if (old?.fields[field] === value) continue;
        const k = `${key}#${field}`;
        this.edits.set(k, [...(this.edits.get(k) ?? []), { phone: phone.name, value, before: old?.fields[field] ?? null }]);
      }
    }
    return text;
  }

  private async reconnect(phones: Phone[]): Promise<Problem[]> {
    const problems: Problem[] = [];
    const add = (rule: string, detail: string) => problems.push({ rule, detail });
    for (const p of phones) for (const u of p.lateUploads.splice(0)) await this.server.push(u.table, u.ops);
    let settled = false;
    for (let round = 0; round < 8 && !settled; round++) {
      // Past the longest retry delay, so nothing is still waiting its turn.
      this.time += 2 * HOUR;
      for (const p of phones) if (!(await p.sync())) add('sync works again', `phone ${p.name} cannot sync`);
      const waiting = await Promise.all(phones.map((p) => p.app.outbox.outboxCount()));
      settled = round > 0 && waiting.every((n) => n === 0);
    }
    if (!settled) add('everything uploads', 'changes are still waiting after 8 good syncs');
    // One more each, so the last phone's upload reaches the first.
    for (const p of phones) await p.sync();

    const cloud = await serverPicture(this.server);
    const seen = visible(cloud);
    const compare = (who: string, mine: Picture, rule: string) => {
      const m = visible(mine);
      for (const [key, item] of seen) {
        const have = m.get(key);
        if (!have) { add(rule, `${who} is missing ${label(key, seen)}`); continue; }
        for (const [f, v] of Object.entries(item.fields)) {
          if (have.fields[f] !== v) add(rule, `${who} shows ${f} "${have.fields[f]}" on ${label(key, seen)}, the server has "${v}"`);
        }
      }
      for (const key of m.keys()) if (!seen.has(key)) add(rule, `${who} still shows ${label(key, m)}, the server does not`);
    };
    for (const p of phones) compare(`phone ${p.name}`, await phonePicture(p.db), 'all the same');

    const kept = new Set<string>();
    for (const p of phones) {
      const row = await p.db.getFirstAsync<{ value: string }>("SELECT value FROM schema_meta WHERE key = 'sync_keep_finished'");
      for (const k of JSON.parse(row?.value ?? '[]') as { uuid: string }[]) kept.add(k.uuid);
    }
    this.keptLastRun = kept.size;
    this.checkLives(cloud, kept, add);
    this.checkVolumes(seen, add);
    if (this.mergesFields) this.checkEdits(cloud, seen, add);

    const before = await this.dump(phones);
    for (const p of phones) await p.sync();
    if ((await this.dump(phones)) !== before) add('syncing again changes nothing', 'another sync changed data');

    const last = phones[phones.length - 1];
    await last.wipe();
    await last.sync();
    await last.sync();
    compare('a new phone', await phonePicture(last.db), 'a new phone gets everything');
    return problems;
  }

  private async dump(phones: Phone[]): Promise<string> {
    const all = [await serverPicture(this.server), ...(await Promise.all(phones.map((p) => phonePicture(p.db))))];
    return JSON.stringify(all.map((p) => [...p].sort(([a], [b]) => (a < b ? -1 : 1))));
  }

  /** `kept`: finished workouts put back after a delete that never saw them finished. */
  private checkLives(cloud: Picture, kept: Set<string>, add: (rule: string, detail: string) => void): void {
    const known = new Set([...this.edits.keys()].map((k) => k.split('#')[0]));
    for (const key of known) {
      const item = cloud.get(key);
      const lives = this.lives.get(key) ?? [];
      if (item && (kept.has(item.id) || kept.has(item.parent ?? ''))) {
        if (item.table === 'workout_logs' && !item.deleted && item.fields.times.split(' ')[1] === 'none') add('only finished ones come back', label(key, cloud));
        continue;
      }
      const deletes = lives.filter((l) => l.deleted);
      if (deletes.length === 0) {
        if (!item || item.deleted) add('nothing vanishes', `${label(key, cloud)} is gone, but nobody deleted it`);
      } else if (deletes.length === lives.length) {
        // Made and deleted before the server ever heard of it: absent is fine.
        if (this.mergesFields && item && !item.deleted) add('deletes stay deleted', `${label(key, cloud)} came back after phone ${deletes[0].phone} deleted it`);
      } else if (new Set(lives.map((l) => l.phone)).size === 1) {
        const want = lives[lives.length - 1].deleted;
        if (item ? item.deleted !== want : !want) add(want ? 'deletes stay deleted' : 'nothing vanishes', `${label(key, cloud)}: the last undo or delete did not stick`);
      }
    }
  }

  /** A finished workout's stored total is the sum of its sets, whoever edited which. */
  private checkVolumes(seen: Picture, add: (rule: string, detail: string) => void): void {
    const sums = new Map<string, number>();
    for (const { table, parent, fields: f } of seen.values()) {
      if (table === 'set_entries' && f.done === 'true') sums.set(parent!, (sums.get(parent!) ?? 0) + Number(f.weight) * Number(f.reps));
    }
    for (const [key, { table, id, fields: f }] of seen) {
      if (table !== 'workout_logs' || f.times.split(' ')[1] === 'none') continue;
      const sum = sums.get(id) ?? 0;
      if (Math.abs(sum - Number(f.volume)) > 0.01) add('totals add up', `${label(key, seen)} says ${f.volume} kg in total, its sets make ${sum} kg`);
    }
  }

  /**
   * The final value of a field must be the last word of one of the phones that
   * changed it, and never one that somebody saw and then replaced. With one
   * phone editing the field that leaves exactly one right answer.
   */
  private checkEdits(cloud: Picture, seen: Picture, add: (rule: string, detail: string) => void): void {
    for (const [k, edits] of this.edits) {
      const [key, field] = k.split('#');
      const item = seen.get(key);
      if (!item || DERIVED.has(`${item.table}.${field}`)) continue;
      const value = item.fields[field];
      const planGone = (v: string) => cloud.get(`user_programs/${v.split(' ')[0]}`)?.deleted;
      // A running plan stops when the plan itself is deleted.
      if (item.table === 'user_active_program' && value === 'none' && edits.some((e) => planGone(e.value))) continue;
      const lastWords = new Map(edits.map((e) => [e.phone, e.value]));
      const others = [...lastWords.keys()];
      if (![...lastWords.values()].includes(value)) {
        const lost = [...lastWords].map(([p, v]) => `phone ${p}'s "${v}"`).join(' and ');
        add('no edit is lost', `${field} on ${label(key, cloud)} is "${value}": ${lost} disappeared${others.length === 1 ? ', and nobody else touched it' : ''}`);
        continue;
      }
      // Only when the value is recognisable: typed once, and not what it was to begin with.
      const typed = edits.findIndex((e) => e.value === value);
      const setOnce = edits.filter((e) => e.value === value).length === 1;
      const replaced = edits.find((e) => e.before === value);
      if (setOnce && replaced && edits.indexOf(replaced) > typed) {
        add('no edit is lost', `${field} on ${label(key, cloud)} is "${value}", which phone ${replaced.phone} had seen and changed to "${replaced.value}"`);
      }
    }
  }
}

function label(key: string, p: Picture): string {
  const [table, id] = key.split('/');
  const f = p.get(key)?.fields;
  const name = f?.name ?? f?.fact ?? f?.plan ?? (table === 'set_entries' ? `the ${f?.weight ?? '?'} kg set` : f?.weight ?? id);
  const kind: Record<string, string> = {
    user_exercises: 'exercise', user_templates: 'routine', user_template_exercises: 'routine row', gyms: 'gym', workout_logs: 'workout',
    set_entries: '', bodyweight_entries: 'body weight', profiles: 'profile', coach_memory: 'fact',
    user_programs: 'plan', user_program_workouts: 'plan day', user_active_program: 'the running plan',
  };
  return `${kind[table]} "${name}"`.trim();
}

/** Drop steps, faults and side stories while the same rule still breaks. */
export async function shrink(history: History, fails: (h: History) => Promise<boolean>, budget = 300): Promise<History> {
  let best = history;
  const attempt = async (h: History): Promise<boolean> => {
    if (budget-- <= 0 || !(await fails(h))) return false;
    best = h;
    return true;
  };
  for (let size = Math.ceil(best.steps.length / 2); size >= 1; size = size === 1 ? 0 : Math.ceil(size / 2)) {
    for (let again = true; again;) {
      again = false;
      for (let i = best.steps.length - size; i >= 0; i -= size) {
        if (await attempt({ ...best, steps: [...best.steps.slice(0, i), ...best.steps.slice(i + size)] })) again = true;
      }
    }
  }
  if (best.phones.length === 3 && !best.steps.some((s) => s.phone === 'C')) await attempt({ ...best, phones: ['A', 'B'] });
  for (let i = 0; i < best.steps.length; i++) {
    const swap = (s: Partial<Step>) => attempt({ ...best, steps: best.steps.map((old, j) => (j === i ? { ...old, ...s } : old)) });
    if (best.steps[i].fault) await swap({ fault: null, meanwhile: undefined });
    if ((best.steps[i].meanwhile?.length ?? 0) > 1) for (const m of best.steps[i].meanwhile!) await swap({ meanwhile: [m] });
    if (best.steps[i].wait) await swap({ wait: 0 });
  }
  return best;
}

export function tell(seed: number, outcome: Outcome): string {
  return [
    `seed ${seed} breaks "${outcome.problems[0].rule}":`,
    ...outcome.problems.slice(0, 4).map((p) => `  - ${p.detail}`),
    'What happened (everyone starts with the same routine, workout and gym, then goes offline):',
    ...outcome.story.map((line, i) => `  ${i + 1}. ${line}`),
    `Again: SYNC_SIM_SEED=${seed} pnpm sim:sync`,
  ].join('\n');
}

export function runSeed(world: World, seed: number, server: SimServer, opts?: { fields: boolean }): Promise<string | null> {
  return runHistory(world, seed, makeHistory(seed), server, opts);
}

/** Null when everything holds, else the shortest story that breaks the same rule. */
export async function runHistory(world: World, seed: number, history: History, server: SimServer, opts?: { fields: boolean }): Promise<string | null> {
  const first = await world.run(history, server, opts);
  if (first.problems.length === 0) return null;
  const rule = first.problems[0].rule;
  const small = await shrink(history, async (h) => (await world.run(h, server, opts)).problems.some((p) => p.rule === rule));
  const again = await world.run(small, server, opts);
  again.problems.sort((a, b) => Number(b.rule === rule) - Number(a.rule === rule));
  return tell(seed, again.problems.length ? again : first);
}
