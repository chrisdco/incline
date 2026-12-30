/**
 * Keeps the simulator honest: its stand-in server (sim/server.ts) and the real
 * SQL (supabase/sync-schema.sql on a throwaway local Postgres) get the same
 * uploads and must give the same answers and end with the same rows. Skipped
 * where Postgres isn't installed.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { afterAll, describe, expect, it, vi } from 'vitest';

import type { PushOp } from '../mappers';
import { TOGETHER } from '../merge';
import { PgServer } from './sim/pg';
import { createRng } from './sim/rng';
import { ModelServer, SIM_USER, type Row } from './sim/server';

// Only the column list is needed from merge.ts, not the phone's database.
vi.mock('@/db/client', () => ({}));

const pg = await PgServer.start();
afterAll(() => pg?.stop());

const T0 = Date.UTC(2026, 0, 1);
const iso = (n: number) => new Date(T0 + n * 1000).toISOString();
const id = (p: string, n: number) => `${p.repeat(8)}-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** Compare data, not spelling: "…Z" and "…+00:00" are the same moment. */
function plain(rows: Row[], like: Row[]): string {
  return JSON.stringify(rows.map((r) => {
    const cols = Object.keys(like.find((l) => l.id === r.id) ?? r).filter((c) => c !== 'synced_at').sort();
    return cols.map((c) => {
      const tidy = (v: unknown): unknown => (typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v) ? Date.parse(v)
        : v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, tidy(x)]) : v ?? null);
      return [c, tidy(r[c])];
    });
  }));
}

it.runIf(process.env.CI)('CI has the Postgres these checks need', () => {
  expect(pg).not.toBeNull();
});

describe.skipIf(!pg)('against the real sync_push', () => {
  it('the stand-in server answers and stores exactly like the SQL', async () => {
    const model = new ModelServer();
    let applied = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const rng = createRng(seed);
      await pg!.reset();
      await model.reset();
      const gym = (): PushOp => {
        const row: Row = {
          id: id('a', rng.int(3)), user_id: 'someone_else', name: `n${rng.int(100)}`, unit: 'metric', bar_weight: rng.int(50), plates: [rng.int(5)],
          sort_order: rng.int(9), created_at: iso(0), updated_at: iso(rng.int(40)), deleted_at: rng.chance(0.15) ? iso(3) : null,
        };
        const op: PushOp = { op: 'upsert', row };
        if (rng.chance(0.7)) {
          op.changed = {};
          for (const c of ['name', 'bar_weight', 'plates', 'deleted_at', 'sort_order']) if (rng.chance(0.4)) op.changed[c] = iso(rng.int(40));
        }
        if (rng.chance(0.15)) return { op: 'delete', row: { id: row.id, updated_at: row.updated_at, deleted_at: row.updated_at }, ...(rng.chance(0.6) ? { changed: { deleted_at: iso(rng.int(40)) } } : {}) };
        return op;
      };
      const set = (): PushOp => ({
        op: 'upsert',
        // Workouts 0 and 1 exist, 2 does not: a missing parent must be refused.
        row: { id: id('c', rng.int(3)), workout_log_id: id('b', rng.int(3)), ref_type: 'catalog', catalog_external_id: 'x', user_exercise_id: null, weight: rng.int(90), reps: 5, completed: true, updated_at: iso(rng.int(40)), deleted_at: null },
        ...(rng.chance(0.5) ? { changed: { weight: iso(rng.int(40)), workout_log_id: iso(rng.int(40)) } } : {}),
      });
      const profile = (): PushOp => ({
        op: 'upsert',
        row: { user_id: SIM_USER, name: rng.chance(0.4) ? '' : `p${rng.int(9)}`, goal: 'strength', onboarding_completed: rng.chance(0.3), bio: `b${rng.int(9)}`, updated_at: iso(rng.int(40)), deleted_at: null },
        ...(rng.chance(0.5) ? { changed: { name: iso(rng.int(40)), bio: iso(rng.int(40)) } } : {}),
      });
      const log = (n: number): PushOp => ({ op: 'upsert', row: { id: id('b', n), name: 'w', started_at: iso(0), updated_at: iso(0), deleted_at: null } });
      const batches: [string, PushOp[]][] = [['workout_logs', [log(0), log(1)]]];
      for (let i = 0; i < 6; i++) {
        const [table, make] = rng.pick([['gyms', gym], ['set_entries', set], ['profiles', profile]] as const);
        batches.push([table, Array.from({ length: 1 + rng.int(4) }, make)]);
      }
      for (const [table, ops] of batches) {
        const real = await pg!.push(table, ops);
        const mine = await model.push(table, ops);
        expect(mine.map((r) => [r.idx, r.status, r.message?.slice(0, 5) ?? null]), `seed ${seed} ${table} ${JSON.stringify(ops)}`)
          .toEqual(real.map((r) => [r.idx, r.status, r.message?.slice(0, 5) ?? null]));
        applied += real.filter((r) => r.status === 'applied').length;
      }
      for (const [table, pk] of [['gyms', 'id'], ['set_entries', 'id'], ['profiles', 'user_id']]) {
        const mine = await model.page(table, pk, 'synced_at', null, Infinity);
        const real = await pg!.page(table, pk, 'synced_at', null, Infinity);
        expect(plain(mine, mine), `seed ${seed} ${table}`).toBe(plain(real, mine));
      }
    }
    expect(applied).toBeGreaterThan(300);
  }, 60_000);

  it('someone writing the table directly (web, Claude) gets field times too', async () => {
    await pg!.reset();
    const gym = id('d', 1);
    await pg!.push('gyms', [{ op: 'upsert', row: { id: gym, name: 'Home', unit: 'metric', bar_weight: 20, plates: [], updated_at: iso(0) } }]);
    await pg!.sql(`UPDATE gyms SET name = 'Web name', updated_at = '${iso(100)}' WHERE id = '${gym}'`);
    // A phone that was offline: an older name loses, an older bar weight nobody else touched does not.
    const row = { id: gym, name: 'Phone name', unit: 'metric', bar_weight: 15, plates: [], updated_at: iso(50) };
    const [res] = await pg!.push('gyms', [{ op: 'upsert', row, changed: { name: iso(50), bar_weight: iso(50) } }]);
    expect(res.status).toBe('applied');
    const [after] = await pg!.byIds('gyms', 'id', [gym]);
    expect(after).toMatchObject({ name: 'Web name', bar_weight: 15 });
    expect(Date.parse(String(after.updated_at))).toBe(Date.parse(iso(100)));
  });

  it('the server moves the same columns together as the phone', () => {
    const sql = readFileSync(path.resolve(__dirname, '../../../supabase/sync-schema.sql'), 'utf8');
    expect(JSON.parse(/c_together constant jsonb := '([^']+)'/.exec(sql)![1])).toEqual(TOGETHER);
  });

  it('a plan started on the web is never mixed with one a phone started before it', async () => {
    await pg!.reset();
    const [one, two] = [id('e', 1), id('e', 2)];
    await pg!.push('user_programs', [one, two].map((p) => ({ op: 'upsert' as const, row: { id: p, name: 'P', updated_at: iso(0) } })));
    const active = { custom_program_id: one as string | null, seed_program_id: null as number | null, started_at: iso(0), starts_on: '2026-01-01', adjustments: {}, deleted_at: null };
    await pg!.push('user_active_program', [{ op: 'upsert', row: { user_id: SIM_USER, ...active, updated_at: iso(0) } }]);
    await pg!.sql(`UPDATE user_active_program SET custom_program_id = '${two}', updated_at = '${iso(100)}'`);
    const mine = { ...active, custom_program_id: null, seed_program_id: 3 };
    const changed = Object.fromEntries(Object.keys(mine).map((c) => [c, iso(50)]));
    const [res] = await pg!.push('user_active_program', [{ op: 'upsert', row: { user_id: SIM_USER, ...mine, updated_at: iso(50) }, changed }]);
    expect(res.status).toBe('stale');
    const [after] = await pg!.byIds('user_active_program', 'user_id', [SIM_USER]);
    expect(after).toMatchObject({ custom_program_id: two, seed_program_id: null });
  });

  it('the access and last-write checks in supabase/tests/sync-access.sql pass, and running the schema twice is safe', async () => {
    await pg!.reset();
    const gym = id('d', 2);
    await pg!.push('gyms', [{ op: 'upsert', row: { id: gym, name: 'Kept', unit: 'metric', bar_weight: 20, plates: [], updated_at: iso(0) } }]);
    const before = await pg!.byIds('gyms', 'id', [gym]);
    await pg!.asOwner('SELECT 1');
    await pg!.sql('RESET ROLE');
    await pg!.loadSchema();
    expect(await pg!.byIds('gyms', 'id', [gym])).toEqual(before);
    const file = path.resolve(__dirname, '../../../supabase/tests/sync-access.sql');
    await pg!.sql(`RESET ROLE;\n${readFileSync(file, 'utf8')}`);
    await pg!.sql('SET ROLE authenticated');
  });
});
