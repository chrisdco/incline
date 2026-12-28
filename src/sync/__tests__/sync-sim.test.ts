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
import { makeHistory, runHistory, runSeed, World, type Step } from './sim/world';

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

const step = (phone: Step['phone'], act: string, more: Partial<Step> = {}): Step => ({ phone, do: act, r: 0, wait: 1000, ...more });
const DAY = 86_400_000;

/**
 * Stories the simulator found, in its own words. `without` = the rule that
 * still breaks on a server where sync-schema.sql has not been run again
 * (whole rows, newest wins). Those are the known failures, listed on purpose.
 */
const STORIES: { story: string; steps: Step[]; without?: string; back?: boolean }[] = [
  { story: 'a new name on one phone, a note on the other: both stay', steps: [step('B', 'renameRoutine'), step('A', 'describeRoutine')], without: 'no edit is lost' },
  { story: 'the same, in the same millisecond', steps: [step('B', 'renameRoutine'), step('A', 'describeRoutine', { wait: 0 })], without: 'no edit is lost' },
  { story: 'one phone fixes the weight of a set, the other the reps', steps: [step('A', 'setReps'), step('B', 'setWeight')], without: 'no edit is lost' },
  { story: 'a deleted gym stays deleted when the other phone edits it', steps: [step('A', 'deleteGym'), step('B', 'gymBar')], without: 'deletes stay deleted' },
  { story: 'a clock 3 days slow does not make a phone lose its own edit', steps: [step('B', 'clock', { skew: -3 * DAY }), step('B', 'workoutNotes')] },
  { story: 'deleting an own exercise keeps the sets logged with it, on every phone', steps: [step('B', 'deleteExercise')] },
  { story: 'deleting a routine keeps the link from past workouts on a new phone', steps: [step('B', 'deleteRoutine')] },
  {
    story: 'a refused row is not parked for days when the clock is put right',
    steps: [step('B', 'clock', { skew: 2 * DAY }), step('B', 'workoutNotes'), step('B', 'sync', { fault: { kind: 'row-refused', n: 0 } }), step('B', 'clock', { skew: 0 })],
  },
  {
    story: 'an edit made while a download is running is kept, next to the one that came down',
    steps: [step('A', 'gymBar'), step('A', 'sync'), step('B', 'sync', { fault: { kind: 'meanwhile', n: 0, where: 'download' }, meanwhile: [step('B', 'renameGym')] })],
  },
  ...(['A', 'B'] as const).map((first) => ({
    story: `finished on phone A, deleted as open on phone B, phone ${first} connects first: it comes back`,
    steps: [
      step('A', 'startWorkout'), step('A', 'logOpenSet'), step('A', 'sync'), step('B', 'sync'), step('B', 'deleteOpenWorkout'),
      step('A', 'logOpenSet'), step('A', 'finishWorkout'), step(first, 'sync'),
    ],
    back: true,
  })),
  { story: 'the answer to an upload is lost, and the other phone edits before it is sent again', steps: [step('B', 'renameGym'), step('B', 'sync', { fault: { kind: 'reply-lost', n: 0 } }), step('A', 'sync'), step('A', 'renameGym'), step('A', 'sync')] },
];

describe.runIf(ONE == null && SECONDS === 0)('sync simulator', () => {
  it('every history ends with everyone agreeing and nothing lost', () => expectAllGood(new ModelServer(), range(1, 45)), 60_000);

  it.each(STORIES)('$story', async ({ steps, back }) => {
    const story = await runHistory(world, 0, { phones: ['A', 'B'], steps }, pg ?? new ModelServer());
    if (story) throw new Error(`\n${story}\n`);
    if (back) expect(world.keptLastRun).toBe(1);
  }, 60_000);

  it.skipIf(!pg)('made-up histories on the real SQL', () => expectAllGood(pg!, range(61, 8)), 60_000);

  it('the same seed is the same run', async () => {
    const twice = [];
    for (let i = 0; i < 2; i++) twice.push((await world.run(makeHistory(12), new ModelServer())).story);
    expect(twice[0].length).toBeGreaterThan(5);
    expect(twice[0]).toEqual(twice[1]);
  });

  // A server where sync-schema.sql has not been run again. The app must keep
  // working; two phones changing one row still lose a side there, as before.
  describe('on a server that cannot merge fields yet', () => {
    const old = new ModelServer(false);
    it('phones still agree and nothing vanishes', () => expectAllGood(old, range(1, 8), { fields: false }), 60_000);
    it.each(STORIES.filter((h) => h.without))('known failure: $story', async ({ steps, without }) => {
      expect(await runHistory(world, 0, { phones: ['A', 'B'], steps }, old, { fields: true })).toMatch(new RegExp(`breaks "${without}"`));
    }, 60_000);
  });
});
