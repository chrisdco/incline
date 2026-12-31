/**
 * A meal's whole way (issue #549), on the real parts: the MCP handlers that
 * Claude calls, the real SQL on a throwaway Postgres, the phone's pull, its own
 * SQLite, the pass that writes to the health store, and the push back. Only the
 * health store is a stand-in, with Health Connect's documented rules: replace by
 * client id, an older version is ignored. Skipped where Postgres isn't installed.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDbHandle } from '@/db/__tests__/sqlite-adapter';

let currentDb: TestDbHandle | null = null;
vi.mock('@/db/client', () => ({ openDatabase: async () => currentDb, openWriterDatabase: async () => currentDb }));
vi.mock('expo-crypto', async () => ({ randomUUID: (await import('node:crypto')).randomUUID }));
vi.mock('@/lib/env', () => ({ SUPABASE_URL: '', SUPABASE_ANON_KEY: '' }));
vi.mock('expo-file-system', () => ({ File: class { exists = false; } }));
vi.mock('@/store/settings-store', () => ({ applyRemoteAccountPrefs: vi.fn(), useSettings: { getState: () => ({}) } }));
vi.mock('../photo-blobs', () => ({ drainPhotoBlobs: vi.fn(), enqueuePhotoBlob: vi.fn(), localPhotoPath: vi.fn() }));

import { listMealsForHealth, listRecentMeals, markMealsInHealth, setMealDeleted } from '@/db/queries/meals';
import type { HealthFood } from '@/health/types';
import { syncMealsToHealth } from '@/health/write-meals';

import { applyRemoteRows } from '../engine';
import type { PushOp } from '../mappers';
import { pullTable, supabasePullSource } from '../pull';
import { pushOutbox } from '../push';
import { getTableCursors, setTableCursor } from '../state';
import { PULL_TABLES } from '../tables';
import { PgServer } from './sim/pg';
import { SIM_USER } from './sim/server';

const pg = await PgServer.start();
afterAll(() => pg?.stop());

const lit = (v: string) => `'${v.replace(/'/g, "''")}'`;

/** The little of PostgREST the handlers use, on the throwaway Postgres, as the service role (no RLS). */
function fakeRest(): SupabaseClient {
  const OPS: Record<string, string> = { eq: '=', gte: '>=', lt: '<', gt: '>' };
  const rest = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input));
    const table = url.pathname.split('/').pop()!;
    const where = ['true'];
    for (const [col, raw] of url.searchParams) {
      if (['select', 'order', 'limit', 'columns', 'offset'].includes(col)) continue;
      const [, op, value] = /^(\w+)\.(.*)$/s.exec(raw)!;
      if (op === 'is') where.push(`${col} IS ${value}`);
      else if (op === 'in') where.push(`${col}::text IN (${value.slice(1, -1).split(',').map((v) => lit(v.replace(/"/g, ''))).join(',')})`);
      else where.push(`${col} ${OPS[op]} ${lit(value)}`);
    }
    const cond = where.join(' AND ');
    const method = init?.method ?? 'GET';
    try {
      if (method === 'GET') {
        const order = url.searchParams.get('order')?.split(',').map((o) => o.replace('.', ' ').replace('.', ' NULLS ')).join(', ');
        const limit = url.searchParams.get('limit');
        const sql = `SELECT ${url.searchParams.get('select') ?? '*'} FROM ${table} WHERE ${cond}${order ? ` ORDER BY ${order}` : ''}${limit ? ` LIMIT ${limit}` : ''}`;
        const out = await pg!.asOwner(`SELECT coalesce(json_agg(q), '[]') FROM (${sql}) q`);
        return new Response(out.trim(), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (method === 'DELETE') await pg!.asOwner(`DELETE FROM ${table} WHERE ${cond}`);
      else {
        const row = JSON.parse(String(init!.body)) as Record<string, unknown>;
        const cols = Object.keys(row);
        const from = `jsonb_populate_record(NULL::${table}, ${lit(JSON.stringify(row))}::jsonb) r`;
        await pg!.asOwner(method === 'POST'
          ? `INSERT INTO ${table} (${cols.join(',')}) SELECT ${cols.map((c) => `r.${c}`).join(',')} FROM ${from}`
          : `UPDATE ${table} t SET ${cols.map((c) => `${c} = r.${c}`).join(',')} FROM ${from} WHERE t.id IN (SELECT id FROM ${table} WHERE ${cond})`);
      }
      return new Response(null, { status: 204 });
    } catch (err) {
      return Response.json({ code: 'XX000', message: String(err) }, { status: 400 });
    }
  };
  return createClient('http://pg.test', 'key', { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: rest } });
}

type Result = { ok: true; data: Record<string, unknown> } | { ok: false; error: string };
type Handler = (ctx: { db: SupabaseClient; userId: string; client: string; label: string; tokenId: null }, args: Record<string, unknown>) => Promise<Result>;
let server: { logMeal: Handler; listMeals: Handler; editMeal: Handler };
let activity: {
  listActivity: (db: SupabaseClient, userId: string) => Promise<{ id: string; tool: string; target_name: string; changes: string[] }[]>;
  undoActivity: (db: SupabaseClient, userId: string, id: string) => Promise<{ ok: boolean; error?: string }>;
};
const db = fakeRest();
const call = (h: Handler, args: Record<string, unknown>, userId = SIM_USER) =>
  h({ db, userId, client: 'claude-code', label: 'Claude Code', tokenId: null }, args);
async function ok(h: Handler, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const r = await call(h, args);
  if (!r.ok) throw new Error(r.error);
  return r.data;
}

const SPEC = PULL_TABLES.find((t) => t.table === 'meal_logs')!;

async function pull(): Promise<void> {
  const cursors = await getTableCursors(['meal_logs']);
  await pullTable(SPEC, cursors.meal_logs, {
    fetchPage: (s, c, limit) => pg!.page(s.cloud, s.idCol, 'synced_at', c.ts ? { ts: c.ts, id: c.id } : null, limit),
    fetchByIds: (s, ids) => pg!.byIds(s.cloud, s.idCol, ids),
  }, (table, rows) => applyRemoteRows(table, rows, SIM_USER), (c) => setTableCursor('meal_logs', c));
}

/** Health Connect as documented: replace by client id unless the version is lower. */
class FakeHealth {
  records = new Map<string, HealthFood>();
  refuse = false;
  writes = 0;
  writeFoods = async (foods: readonly HealthFood[]) => {
    if (this.refuse) return false;
    this.writes += 1;
    for (const f of foods) if ((this.records.get(f.key)?.version ?? 0) <= f.version) this.records.set(f.key, f);
    return true;
  };
  deleteFoods = async (keys: readonly string[]) => {
    if (this.refuse) return false;
    for (const k of keys) this.records.delete(k);
    return true;
  };
  get names() {
    return [...this.records.values()].map((f) => `${f.name} ${f.kcal}`).sort();
  }
}
let health: FakeHealth;
const pass = (floor = 0, batch?: number) => syncMealsToHealth({ port: health, list: listMealsForHealth, mark: markMealsInHealth, floor, batch });
const phoneSync = async () => {
  await pull();
  return pass();
};

const food = (name: string, kcal: number, amount = '1') => ({ name, amount, kcal, protein_g: 5, carbs_g: 10, fat_g: 2 });
const LUNCH = { meal_type: 'lunch', items: [food('Chapati', 300, '3 pieces'), food('Dal', 180, '1 katori')] };
const tick = () => new Promise((r) => setTimeout(r, 3));

describe.skipIf(!pg)('a meal from Claude to the health store', () => {
  beforeAll(async () => {
    const root = path.resolve(__dirname, '../../../supabase');
    await pg!.asOwner(readFileSync(path.join(root, 'mcp-activity.sql'), 'utf8'));
    server = (await import(/* @vite-ignore */ path.join(root, 'functions/incline-mcp/meals.ts'))) as typeof server;
    activity = (await import(/* @vite-ignore */ path.join(root, 'functions/incline-mcp/activity.ts'))) as typeof activity;
  });
  beforeEach(async () => {
    await pg!.reset();
    await pg!.asOwner('DELETE FROM mcp_activity');
    currentDb = createTestDatabase().db;
    health = new FakeHealth();
  });

  it('logs, lists, reaches the phone and the health store, once', async () => {
    const logged = await ok(server.logMeal, LUNCH);
    expect(logged).toMatchObject({ already_logged: false, totals: { kcal: 480, protein_g: 10 } });
    expect(await ok(server.logMeal, LUNCH)).toMatchObject({ already_logged: true, meal_id: logged.meal_id });
    const list = await ok(server.listMeals, {});
    expect((list.meals as unknown[]).length).toBe(1);

    await pull();
    expect((await listRecentMeals())[0]).toMatchObject({ uuid: logged.meal_id, mealType: 'lunch', inHealth: false });
    expect(await pass()).toEqual({ written: 1, deleted: 0, ok: true });
    expect(health.names).toEqual(['Chapati (3 pieces) 300', 'Dal (1 katori) 180']);
    expect((await listRecentMeals())[0]!.inHealth).toBe(true);
    await phoneSync();
    expect(health.writes).toBe(1);
  });

  it('an edit previews first, then changes the same record and takes the dropped food away', async () => {
    const { meal_id } = await ok(server.logMeal, LUNCH);
    await phoneSync();
    const before = [...health.records.values()].find((f) => f.name.startsWith('Chapati'))!;
    const edit = { meal_id, items: [food('chapati', 200, '2 pieces'), food('Curd', 60)] };
    const preview = await ok(server.editMeal, edit);
    expect(preview).toMatchObject({ applied: false });
    expect((preview.changes as string[]).join('\n')).toMatch(/300 kcal.*→.*200 kcal[\s\S]*Add Curd[\s\S]*Remove Dal[\s\S]*Total: 480 → 260/);
    await phoneSync();
    expect(health.names).toContain('Dal (1 katori) 180');

    await tick();
    expect(await ok(server.editMeal, { ...edit, apply: true })).toMatchObject({ applied: true });
    await phoneSync();
    expect(health.names).toEqual(['Curd (1) 60', 'chapati (2 pieces) 200']);
    expect(health.records.get(before.key)).toMatchObject({ kcal: 200 });
  });

  it('undo takes back a log, an edit and a removal, and refuses over a newer change', async () => {
    const { meal_id } = await ok(server.logMeal, LUNCH);
    await tick();
    await ok(server.editMeal, { meal_id, meal_type: 'dinner', apply: true });
    await tick();
    await ok(server.editMeal, { meal_id, remove: true, apply: true });
    await phoneSync();
    expect(health.records.size).toBe(0);
    const [removed, edited, logged] = await activity.listActivity(db, SIM_USER);
    expect([removed!.tool, edited!.tool, logged!.tool]).toEqual(['edit_meal', 'edit_meal', 'log_meal']);
    expect(logged!.target_name).toBe('lunch: Chapati and Dal');
    expect(await activity.undoActivity(db, SIM_USER, edited!.id)).toEqual({ ok: false, error: 'gone' });

    await tick();
    expect(await activity.undoActivity(db, SIM_USER, removed!.id)).toEqual({ ok: true });
    await phoneSync();
    expect(health.records.size).toBe(2);
    expect((await ok(server.listMeals, {})).meals).toMatchObject([{ meal_type: 'dinner' }]);
    expect(await activity.undoActivity(db, SIM_USER, removed!.id)).toEqual({ ok: false, error: 'already' });
    expect(await activity.undoActivity(db, SIM_USER, logged!.id)).toEqual({ ok: false, error: 'changed_since' });
  });

  it('undoing a log removes it from the health store too', async () => {
    await ok(server.logMeal, LUNCH);
    await phoneSync();
    await tick();
    const [logged] = await activity.listActivity(db, SIM_USER);
    expect(await activity.undoActivity(db, SIM_USER, logged!.id)).toEqual({ ok: true });
    await phoneSync();
    expect(health.records.size).toBe(0);
  });

  it('removed on the phone, and put back: the server and Claude follow', async () => {
    const { meal_id } = await ok(server.logMeal, LUNCH);
    await phoneSync();
    const push = () => pushOutbox(SIM_USER, (table, ops: PushOp[]) => pg!.push(table, ops));
    await setMealDeleted(String(meal_id), Date.now());
    await pass();
    expect(health.records.size).toBe(0);
    expect(await push()).toMatchObject({ pushed: 1, failed: 0, tableErrors: [] });
    expect((await ok(server.listMeals, {})).meals).toEqual([]);
    expect(await call(server.editMeal, { meal_id, remove: true, apply: true })).toMatchObject({ ok: false });

    await setMealDeleted(String(meal_id), null);
    expect(await push()).toMatchObject({ pushed: 1, failed: 0 });
    await phoneSync();
    expect(health.records.size).toBe(2);
    expect(((await ok(server.listMeals, {})).meals as unknown[]).length).toBe(1);
  });

  it('a refused write is tried again, and what may already be there is still cleaned up', async () => {
    const { meal_id } = await ok(server.logMeal, LUNCH);
    health.refuse = true;
    expect(await phoneSync()).toMatchObject({ ok: false });
    expect((await listRecentMeals())[0]!.inHealth).toBe(false);
    // Killed after the write, before it was noted: the meal is then deleted.
    health.refuse = false;
    const real = markMealsInHealth;
    let marks = 0;
    await syncMealsToHealth({
      port: health, list: listMealsForHealth, floor: 0,
      mark: async (done) => { if (marks++ === 0) await real(done); else throw new Error('killed'); },
    }).catch(() => {});
    expect(health.records.size).toBe(2);
    await setMealDeleted(String(meal_id), Date.now());
    await pass();
    expect(health.records.size).toBe(0);
  });

  it('a phone with a fast clock never makes the health store ignore a later edit', async () => {
    const { meal_id } = await ok(server.logMeal, LUNCH);
    await phoneSync();
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 600_000);
    await setMealDeleted(String(meal_id), Date.now());
    await setMealDeleted(String(meal_id), null);
    await pass();
    vi.restoreAllMocks();
    // Claude's edit carries the server's, earlier, time.
    await pg!.sql(`UPDATE meal_logs SET items = '[{"id":"z","name":"Dal","amount":"","kcal":50,"protein_g":1,"carbs_g":1,"fat_g":1}]', updated_at = now() WHERE id = '${String(meal_id)}'`);
    await currentDb!.runAsync("DELETE FROM sync_outbox");
    await phoneSync();
    expect(health.names).toEqual(['Dal 50']);
    await pg!.sql(`UPDATE meal_logs SET items = '[{"id":"z","name":"Dal","amount":"","kcal":60,"protein_g":1,"carbs_g":1,"fat_g":1}]', updated_at = now() - interval '1 hour' WHERE id = '${String(meal_id)}'`);
    await phoneSync();
    expect(health.names).toEqual(['Dal 60']);
  });

  it('saving switched off: a removed meal still goes, a new one stays out', async () => {
    const { meal_id } = await ok(server.logMeal, LUNCH);
    await phoneSync();
    await ok(server.logMeal, { ...LUNCH, meal_type: 'snack' });
    await setMealDeleted(String(meal_id), Date.now());
    await pull();
    expect(await syncMealsToHealth({ port: health, list: listMealsForHealth, mark: markMealsInHealth, floor: null })).toEqual({ written: 0, deleted: 1, ok: true });
    expect(health.records.size).toBe(0);
  });

  it("undo never brings back what the user deleted, a routine as much as a meal", async () => {
    const early = new Date(Date.now() - 3_600_000).toISOString();
    const late = new Date().toISOString();
    const routine = '00000000-0000-4000-8000-00000000000a';
    const { meal_id } = await ok(server.logMeal, LUNCH);
    await pg!.asOwner(`INSERT INTO user_templates (id, user_id, name, updated_at, deleted_at) VALUES ('${routine}', '${SIM_USER}', 'Push', '${late}', '${early}');
      UPDATE meal_logs SET updated_at = '${late}', deleted_at = '${early}' WHERE id = '${String(meal_id)}';
      INSERT INTO mcp_activity (user_id, client, tool, target_kind, target_id, target_name, snapshot, applied_at) VALUES
        ('${SIM_USER}', 'c', 'edit_routine', 'routine', '${routine}', 'Push', '{"parent":{"name":"Old"},"rows":[]}', '${late}'),
        ('${SIM_USER}', 'c', 'edit_meal', 'meal', '${String(meal_id)}', 'x', '{"parent":{"meal_type":"snack"},"rows":[]}', '${late}')`);
    for (const a of (await activity.listActivity(db, SIM_USER)).filter((x) => x.tool !== 'log_meal')) {
      expect(await activity.undoActivity(db, SIM_USER, a.id), a.tool).toEqual({ ok: false, error: 'gone' });
    }
    expect((await pg!.asOwner(`SELECT count(*) FROM user_templates WHERE deleted_at IS NOT NULL`)).trim()).toBe('1');
  });

  it('leaves meals from before saving was switched on alone, and gets through many', async () => {
    for (let i = 0; i < 7; i += 1) {
      await ok(server.logMeal, { ...LUNCH, items: [food(`Food ${i}`, 100)], eaten_at: new Date(Date.now() - i * 86_400_000).toISOString() });
    }
    await pull();
    expect(await pass(Date.now() - 5.5 * 86_400_000, 2)).toMatchObject({ written: 6, ok: true });
    expect(await listMealsForHealth(Date.now() - 5.5 * 86_400_000, 10)).toEqual([]);
  });

  it("never touches someone else's meal", async () => {
    const { meal_id } = await ok(server.logMeal, LUNCH);
    expect(await call(server.editMeal, { meal_id, remove: true, apply: true }, 'user_other')).toEqual({ ok: false, error: 'no such meal; use list_meals' });
    expect(await call(server.listMeals, {}, 'user_other')).toMatchObject({ ok: true, data: { meals: [] } });
  });
});

describe('a server without the meals table yet', () => {
  const answer = (code: string) => {
    const q: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'order', 'or']) q[m] = () => q;
    q.limit = async () => ({ data: null, error: { code, message: 'x' } });
    return supabasePullSource({ from: () => q } as unknown as SupabaseClient, 'u');
  };
  const start = { ts: null, id: null, retry: {} };
  it('reads as empty, so everything else still syncs', async () => {
    expect(await answer('PGRST205').fetchPage(SPEC, start, 10)).toEqual([]);
    expect(await answer('42P01').fetchPage(SPEC, start, 10)).toEqual([]);
  });
  it('other errors, and other tables, still stop the run', async () => {
    await expect(answer('42501').fetchPage(SPEC, start, 10)).rejects.toBeTruthy();
    await expect(answer('PGRST205').fetchPage(PULL_TABLES[1]!, start, 10)).rejects.toBeTruthy();
  });
});
