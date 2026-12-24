/**
 * One virtual phone: its own SQLite file (in memory), its own copy of the app's
 * data and sync modules (so nothing module-level is shared between phones), its
 * own clock, and a network that can fail on purpose.
 *
 * Real: query modules (sessions, templates, gyms …), outbox, push, pull,
 * cursors, applyRemoteRow, runSync. Stand-ins: native modules, sign-in, photo
 * files, the settings store, and the HTTP client (`cloudClient`, which speaks
 * the few PostgREST calls sync makes).
 */
import { vi } from 'vitest';

import { createTestDatabase, type TestDbHandle } from '@/db/__tests__/sqlite-adapter';
import type { PushOp } from '../../mappers';
import { SIM_USER, type PageCursor, type Row, type SimServer } from './server';

export type PhoneName = 'A' | 'B' | 'C';

/** What goes wrong during one sync. `n` counts calls (or writes) from 0. */
export type Fault =
  | { kind: 'request-lost'; n: number }
  | { kind: 'reply-lost'; n: number }
  | { kind: 'sent-twice'; n: number }
  | { kind: 'late-duplicate'; n: number }
  | { kind: 'half-batch'; n: number }
  | { kind: 'row-refused'; n: number }
  | { kind: 'download-fails'; n: number }
  | { kind: 'killed'; n: number }
  | { kind: 'meanwhile'; n: number; where: 'upload' | 'download' };

class Killed extends Error {}

async function loadApp(name: PhoneName, ctx: { db: () => TestDbHandle; client: () => unknown }) {
  vi.resetModules();
  const open = async () => ctx.db();
  vi.doMock('@/db/client', () => ({ openDatabase: open, openWriterDatabase: open, isDatabaseReady: () => true }));
  let n = 0;
  const uuids = { reset: () => { n = 0; } };
  const prefix = { A: 'a', B: 'b', C: 'c' }[name].repeat(8);
  vi.doMock('expo-crypto', () => ({ randomUUID: () => `${prefix}-0000-4000-8000-${String(++n).padStart(12, '0')}` }));
  vi.doMock('@/lib/env', () => ({ SUPABASE_URL: 'https://x.test', SUPABASE_ANON_KEY: 'k' }));
  vi.doMock('expo-file-system', () => ({ File: class { exists = false; } }));
  vi.doMock('expo-file-system/legacy', () => ({ documentDirectory: 'file:///tmp/', deleteAsync: async () => {} }));
  vi.doMock('@/lib/messages', () => ({ sendWaiting: async () => {} }));
  vi.doMock('@/lib/telemetry/events', () => ({ uploadAppEvents: async () => {} }));
  vi.doMock('@/lib/telemetry/track', () => ({ track: () => {} }));
  vi.doMock('@/lib/error-sink', () => ({ captureError: () => {} }));
  const markWhatsNewSeen = vi.fn();
  vi.doMock('@/store/settings-store', () => ({ applyRemoteAccountPrefs: () => {}, useSettings: { getState: () => ({ hiddenSeedTemplates: [], markWhatsNewSeen }) } }));
  vi.doMock('@/sync/photo-blobs', () => ({ drainPhotoBlobs: async () => {}, enqueuePhotoBlob: async () => {}, localPhotoPath: () => '' }));
  vi.doMock('@/sync/supabase-auth', () => ({
    syncBackendReady: () => true,
    getSyncClient: async () => ({ ok: true, client: ctx.client() }),
  }));
  const [engine, outbox, sessions, templates, exercises, gyms, bodyweight, profile, programs, memory, keep] = await Promise.all([
    import('@/sync/engine'),
    import('@/sync/outbox'),
    import('@/db/queries/sessions'),
    import('@/db/queries/templates'),
    import('@/db/queries/exercises'),
    import('@/db/queries/gyms'),
    import('@/db/queries/bodyweight'),
    import('@/db/queries/profile'),
    import('@/db/queries/programs'),
    import('@/db/queries/memory'),
    import('@/sync/keep-finished'),
  ]);
  return { engine, outbox, sessions, templates, exercises, gyms, bodyweight, profile, programs, memory, keep, uuids, markWhatsNewSeen };
}

export type App = Awaited<ReturnType<typeof loadApp>>;

const realNow = Date.now.bind(Date);
/** Whose clock `Date.now()` reads. Swapped as control moves between phones. */
let active: Phone | null = null;

export function installClock(): void {
  Date.now = () => (active ? active.now() : realNow());
}
export function uninstallClock(): void {
  Date.now = realNow;
}

export class Phone {
  db!: TestDbHandle;
  private close: (() => void) | null = null;
  private dead = false;
  private inTransaction = false;
  private writesLeft: number | null = null;
  private fault: Fault | null = null;
  private calls = { upload: 0, download: 0 };
  private meanwhile: (() => Promise<void>) | null = null;
  /** Uploads a slow network delivers again later. */
  lateUploads: { table: string; ops: PushOp[] }[] = [];
  /** This phone's clock minus the true time. */
  skew = 0;
  app!: App;

  private constructor(
    readonly name: PhoneName,
    private readonly world: { trueNow: () => number; server: () => SimServer },
  ) {}

  static async boot(name: PhoneName, world: { trueNow: () => number; server: () => SimServer }): Promise<Phone> {
    const phone = new Phone(name, world);
    phone.app = await loadApp(name, { db: () => phone.db, client: () => phone.cloudClient() });
    return phone;
  }

  now(): number {
    return this.world.trueNow() + this.skew;
  }

  /** A new, empty install, signed in. */
  async wipe(): Promise<void> {
    this.close?.();
    const t = createTestDatabase({ beforeStatement: (sql) => this.beforeWrite(sql) });
    this.close = t.close;
    this.dead = false;
    this.inTransaction = false;
    this.writesLeft = null;
    this.fault = null;
    this.lateUploads = [];
    this.skew = 0;
    this.app.uuids.reset();
    this.db = this.guard(t.db);
    await this.db.runAsync("INSERT INTO schema_meta (key, value) VALUES ('owner_user_id', ?)", SIM_USER);
    for (const [id, name] of [[1, 'Bench Press'], [2, 'Squat']] as const) {
      await this.db.runAsync(
        `INSERT INTO exercises (id, name, primary_muscle, equipment, category, is_compound, is_custom, source, external_id, uuid, created_at, updated_at)
         VALUES (?, ?, 'chest', 'barbell', 'strength', 1, 0, 'seed', ?, ?, 0, 0)`,
        id, name, `seed:${id}`, `seed-${id}`,
      );
    }
  }

  shutdown(): void {
    this.close?.();
    this.close = null;
  }

  /** Every read and write fails once the app is dead; an open transaction is lost with it. */
  private guard(db: TestDbHandle): TestDbHandle {
    const alive = () => { if (this.dead) throw new Killed('app is not running'); };
    return {
      // SQLite drops an unfinished write by itself when a killed app reopens.
      execAsync: async (sql) => { if (!/^ROLLBACK/.test(sql)) alive(); await db.execAsync(sql); this.noteTransaction(sql); },
      runAsync: async (sql, ...p) => { alive(); return db.runAsync(sql, ...p); },
      getFirstAsync: async (sql, ...p) => { alive(); return db.getFirstAsync(sql, ...p); },
      getAllAsync: async (sql, ...p) => { alive(); return db.getAllAsync(sql, ...p); },
      withTransactionAsync: async (task) => { alive(); return db.withTransactionAsync(task); },
    };
  }

  private noteTransaction(sql: string): void {
    if (/^BEGIN/.test(sql)) this.inTransaction = true;
    if (/^(COMMIT|ROLLBACK)/.test(sql)) this.inTransaction = false;
  }

  private beforeWrite(sql: string): void {
    if (this.writesLeft == null || /^(ROLLBACK|PRAGMA)/.test(sql)) return;
    if (this.writesLeft-- > 0) return;
    this.writesLeft = null;
    this.dead = true;
    throw new Killed('app killed');
  }

  /** Run `fn` as this phone: its clock, its database. Nests. */
  async as<T>(fn: (app: App) => Promise<T>): Promise<T> {
    const before = active;
    active = this;
    try {
      return await fn(this.app);
    } finally {
      active = before;
    }
  }

  async sync(fault: Fault | null = null, meanwhile: (() => Promise<void>) | null = null): Promise<boolean> {
    this.fault = fault;
    this.meanwhile = meanwhile;
    this.calls = { upload: 0, download: 0 };
    this.writesLeft = fault?.kind === 'killed' ? fault.n : null;
    try {
      const res = await this.as((app) => app.engine.runSync({ userId: SIM_USER, getToken: async () => 't' }));
      return res.ok;
    } catch (err) {
      if (!this.dead) throw err;
      return false;
    } finally {
      this.fault = null;
      this.meanwhile = null;
      this.writesLeft = null;
      // Reopened: SQLite drops what was not committed (the adapter rolled it back).
      this.dead = false;
      if (this.inTransaction) throw new Error('simulator bug: transaction left open');
    }
  }

  private hits(kind: Fault['kind'], n: number): boolean {
    return this.fault?.kind === kind && this.fault.n === n;
  }

  private async runMeanwhile(where: 'upload' | 'download', n: number): Promise<void> {
    if (this.fault?.kind !== 'meanwhile' || this.fault.where !== where || this.fault.n !== n) return;
    const job = this.meanwhile;
    this.meanwhile = null;
    await job?.();
  }

  private async upload(table: string, ops: PushOp[]) {
    const n = this.calls.upload++;
    const server = this.world.server();
    const net = { data: null, error: { message: 'network request failed' }, status: 0 };
    if (this.hits('request-lost', n)) return net;
    // The wire carries JSON: undefined keys are gone, and nothing is shared.
    const sent = JSON.parse(JSON.stringify(ops)) as PushOp[];
    let data;
    if (this.hits('half-batch', n)) {
      data = await server.push(table, sent.slice(0, Math.floor(sent.length / 2)));
    } else if (this.hits('row-refused', n)) {
      const rest = await server.push(table, sent.slice(1));
      data = [{ idx: 0, status: 'error', message: '40001: try again' }, ...rest.map((r) => ({ ...r, idx: r.idx + 1 }))];
    } else {
      data = await server.push(table, sent);
    }
    if (this.hits('sent-twice', n)) data = await server.push(table, sent);
    if (this.hits('late-duplicate', n)) this.lateUploads.push({ table, ops: sent });
    await this.runMeanwhile('upload', n);
    if (this.hits('reply-lost', n)) return net;
    return { data, error: null, status: 200 };
  }

  private cloudClient() {
    const from = (table: string) => {
      const q = { order: [] as string[], limit: Infinity, after: null as PageCursor | null, ids: null as string[] | null, idCol: 'id' };
      const run = async () => {
        const n = this.calls.download++;
        if (this.hits('download-fails', n)) return { data: null, error: { message: 'network request failed' } };
        const server = this.world.server();
        const data = q.ids
          ? await server.byIds(table, q.idCol, q.ids)
          : await server.page(table, q.order[1] ?? 'user_id', q.order[0] ?? 'updated_at', q.after, q.limit);
        // Answers are read now; the phone (or another one) carries on before they arrive.
        await this.runMeanwhile('download', n);
        return { data, error: null };
      };
      const query = {
        select: () => query,
        eq: () => query,
        or: (filter: string) => { q.after = parseFilter(filter); return query; },
        in: (col: string, ids: string[]) => { q.idCol = col; q.ids = ids; return query; },
        order: (col: string) => { q.order.push(col); return query; },
        limit: (n: number) => { q.limit = n; return query; },
        maybeSingle: async () => {
          const res = await run();
          return { ...res, data: (res.data as Row[] | null)?.[0] ?? null };
        },
        then: (ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) => run().then(ok, fail),
      };
      return query;
    };
    return { from, rpc: (_: string, a: { p_table: string; p_ops: PushOp[] }) => this.upload(a.p_table, a.p_ops) };
  }
}

/** Reads back what pull.ts `cursorFilter` writes. */
function parseFilter(filter: string): PageCursor {
  const strict = /^(\w+)\.gt\."([^"]+)",and\(\1\.eq\."\2",\w+\.gt\."([^"]+)"\)$/.exec(filter);
  if (strict) return { col: strict[1], ts: strict[2], id: strict[3] };
  const inclusive = /^(\w+)\.gte\."([^"]+)"$/.exec(filter);
  if (inclusive) return { col: inclusive[1], ts: inclusive[2], id: null };
  throw new Error(`simulator cannot read this filter: ${filter}`);
}
