/**
 * Sync simulator (docs/decisions/SYNC-MERGE.md): made-up histories on 2-3 phones
 * with bad networks and wrong clocks, run through the real sync code. The same
 * seed is always the same history. A failure prints the shortest story that
 * still breaks.
 *
 *   pnpm test                       the quick set below
 *   pnpm sim:sync                   a minute of new histories (SYNC_SIM_SECONDS)
 *   SYNC_SIM_SEED=42 pnpm sim:sync  one history again
 *
 * Runs against a stand-in server (kept honest by server-model.test.ts) and,
 * where Postgres is installed, against the real supabase/sync-schema.sql.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { installClock, uninstallClock } from './sim/phone';
import { PgServer } from './sim/pg';
import { ModelServer, type SimServer } from './sim/server';
import { makeHistory, runSeed, World } from './sim/world';

const ONE = process.env.SYNC_SIM_SEED ? Number(process.env.SYNC_SIM_SEED) : null;
const SECONDS = Number(process.env.SYNC_SIM_SECONDS ?? 0);

const pg = await PgServer.start();
let world: World;
beforeAll(async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  installClock();
  world = await World.create();
}, 60_000);
afterAll(async () => {
  world?.close();
  uninstallClock();
  vi.restoreAllMocks();
  await pg?.stop();
});

async function expectAllGood(server: SimServer, seeds: number[], opts?: { fields: boolean }) {
  for (const seed of seeds) {
    const story = await runSeed(world, seed, server, opts);
    if (story) throw new Error(`\n${story}\n`);
  }
}
const range = (from: number, count: number) => Array.from({ length: count }, (_, i) => from + i);

describe.runIf(ONE != null)('one history', () => {
  it(`seed ${ONE}`, () => expectAllGood(pg ?? new ModelServer(), [ONE!]), 120_000);
});

describe.runIf(SECONDS > 0)('long run', () => {
  it(`${SECONDS} seconds of new histories`, async () => {
    const model = new ModelServer();
    const until = performance.now() + SECONDS * 1000;
    let seed = Number(process.env.SYNC_SIM_FROM ?? 10_000);
    const counts = { 'stand-in server': 0, 'real SQL': 0 };
    while (performance.now() < until) {
      const real = pg != null && seed % 2 === 0;
      await expectAllGood(real ? pg : model, [seed++]);
      counts[real ? 'real SQL' : 'stand-in server']++;
    }
    console.info(`sync simulator: ${counts['stand-in server']} histories on the stand-in server, ${counts['real SQL']} on the real SQL, last seed ${seed - 1}`);
  }, SECONDS * 1000 + 120_000);
});

describe.runIf(ONE == null && SECONDS === 0)('sync simulator', () => {
  it('every history ends with everyone agreeing and nothing lost', () => expectAllGood(new ModelServer(), range(1, 60)), 60_000);

  it.skipIf(!pg)('the same on the real SQL', () => expectAllGood(pg!, range(61, 12)), 60_000);

  it('the same seed is the same run', async () => {
    const twice = [];
    for (let i = 0; i < 2; i++) twice.push((await world.run(makeHistory(12), new ModelServer())).story);
    expect(twice[0].length).toBeGreaterThan(5);
    expect(twice[0]).toEqual(twice[1]);
  });

  // A server where sync-schema.sql has not been run again. The app must keep
  // working; two phones changing one row still lose a side, as before.
  describe('on a server that cannot merge fields yet', () => {
    const old = new ModelServer(false);
    it('phones still agree and nothing vanishes', () => expectAllGood(old, range(1, 10), { fields: false }), 60_000);
    // Known failures, here on purpose: they go away once sync-schema.sql is run
    // on the server. If one starts passing there, this list is out of date.
    it.each([
      [8, 'no edit is lost', 'a new name on one phone and a note on the other: only one is kept'],
      [30, 'deletes stay deleted', 'an edit made on the other phone brings a deleted gym back'],
    ])('known failure, seed %i breaks "%s": %s', async (seed, rule) => {
      expect(await runSeed(world, seed, old, { fields: true })).toContain(`breaks "${rule}"`);
    }, 60_000);
  });
});
