/**
 * One workout, two phones, told step by step through the real queries and sync
 * (the simulator's phones and stand-in server). For what made-up histories
 * don't reach: phones whose exercise lists differ, and a workout deleted
 * elsewhere while it is still open here.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { installClock, Phone, uninstallClock, type PhoneName } from './sim/phone';
import { ModelServer } from './sim/server';

const MIN = 60_000;
const HOUR = 60 * MIN;
let time = 0;
let server = new ModelServer();
let a: Phone;
let b: Phone;

beforeAll(async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  installClock();
  const boot = (name: PhoneName) => Phone.boot(name, { trueNow: () => time, server: () => server });
  a = await boot('A');
  b = await boot('B');
}, 60_000);
afterAll(() => {
  a?.shutdown();
  b?.shutdown();
  uninstallClock();
  vi.restoreAllMocks();
});
const reset = async () => {
  time = Date.UTC(2026, 5, 1, 9);
  server = new ModelServer();
  for (const p of [a, b]) {
    await p.wipe();
    // What a signed-in phone has: without a name the pull starts over from the profile.
    await p.db.runAsync("INSERT OR IGNORE INTO user_profile (id, name, goal, unit, experience_level, onboarding_completed, uuid) VALUES (1, 'P', 'build_muscle', 'metric', 'intermediate', 1, ?)", `profile-${p.name}`);
  }
};
beforeEach(reset);

const sync = async (...phones: Phone[]) => {
  for (const p of phones) {
    time += MIN;
    expect(await p.sync()).toBe(true);
  }
};
const start = (p: Phone, template: number | null = null) => p.as((app) => app.sessions.startWorkout(template, 'Push'));
const log = (p: Phone, workout: number, exercise: number, weight: number) =>
  p.as(async (app) => {
    time += MIN;
    const id = await app.sessions.addSet(workout, exercise);
    await app.sessions.updateSet(id, { weight, reps: 5, completed: true });
    return id;
  });
const finish = (p: Phone, workout: number) => p.as((app) => app.sessions.finishWorkout(workout));
const theWorkout = (p: Phone) =>
  p.db.getFirstAsync<{ id: number; total_volume: number; deleted_at: number | null; template_id: number | null; ended_at: number | null }>('SELECT * FROM workout_logs');
const weights = async (p: Phone) =>
  (await p.db.getAllAsync<{ weight: number }>('SELECT weight FROM set_entries WHERE deleted_at IS NULL ORDER BY weight')).map((s) => s.weight);
const onServer = async (table: string) => server.page(table, 'id', 'synced_at', null, 100);

/** An exercise from the online list that only some phones have so far. */
const addCatalogExercise = async (p: Phone) =>
  (await p.db.runAsync(
    `INSERT INTO exercises (name, primary_muscle, equipment, category, is_compound, is_custom, source, external_id, uuid, created_at, updated_at)
     VALUES ('Pendlay Row', 'back', 'barbell', 'strength', 1, 0, 'exercisedb', 'x-900', 'x-900', 0, 0)`,
  )).lastInsertRowId;

describe('an exercise the other phone does not have yet', () => {
  it('does not lower the total of the workout, however often the phones sync', async () => {
    const workout = await start(a);
    await sync(a, b, b);
    await log(a, workout, 1, 60);
    await log(a, workout, await addCatalogExercise(a), 80);
    await finish(a, workout);
    await sync(a, b, a, b, a);
    expect(await weights(b)).toEqual([60]);
    expect((await theWorkout(b))?.total_volume).toBe(700);
    expect((await onServer('workout_logs'))[0].total_volume).toBe(700);
  });

  it('nor when a set is fixed on the phone that cannot show the other one', async () => {
    const workout = await start(a);
    await log(a, workout, 1, 60);
    await log(a, workout, await addCatalogExercise(a), 80);
    await finish(a, workout);
    await sync(a, b);
    const set = await b.db.getFirstAsync<{ id: number }>('SELECT id FROM set_entries');
    await b.as((app) => app.sessions.updateSet(set!.id, { weight: 70 }));
    await sync(b, a);
    expect((await theWorkout(b))?.total_volume).toBe(750);
    expect((await theWorkout(a))?.total_volume).toBe(750);
  });

  it('its sets appear when the exercise arrives a day and many syncs later', async () => {
    const workout = await start(a);
    await log(a, workout, await addCatalogExercise(a), 80);
    await finish(a, workout);
    await sync(a);
    for (let i = 0; i < 12; i++) await sync(b);
    expect(await weights(b)).toEqual([]);
    await addCatalogExercise(b);
    for (let i = 0; i < 10; i++) await sync(b);
    expect(await weights(b)).toEqual([80]);
  });
});

it('a set corrected, then removed, then put back after a sync keeps the correction', async () => {
  const workout = await start(a);
  const set = await log(a, workout, 1, 60);
  await sync(a, b);
  await a.as((app) => app.sessions.updateSet(set, { weight: 80 }));
  await a.as((app) => app.sessions.removeSet(set));
  await sync(a, b);
  expect(await weights(b)).toEqual([]);
  await a.as((app) => app.sessions.restoreSet(set));
  await sync(a, b);
  for (const p of [a, b]) expect(await weights(p)).toEqual([80]);
});

describe('a workout deleted on the other phone', () => {
  it('and then finished here, with the delete already received: it comes back with every set done', async () => {
    const workout = await start(a);
    await log(a, workout, 1, 60);
    const wrong = await log(a, workout, 1, 999);
    await a.as((app) => app.sessions.removeSet(wrong));
    await sync(a, b);
    await b.as(async (app) => app.sessions.deleteWorkout((await theWorkout(b))!.id));
    await sync(b, a);
    expect((await theWorkout(a))?.deleted_at).not.toBeNull();
    await log(a, workout, 1, 70);
    expect(await finish(a, workout)).toMatchObject({ restored: true });
    await sync(a, b, a);
    for (const p of [a, b]) {
      expect(await theWorkout(p)).toMatchObject({ deleted_at: null, total_volume: 650 });
      expect(await weights(p)).toEqual([60, 70]);
    }
  });

  const kept = (p: Phone) => p.as((app) => app.keep.listKeptWorkouts());
  const both = async (volume: number, sets: number[]) => {
    for (const p of [a, b]) {
      expect(await theWorkout(p)).toMatchObject({ deleted_at: null, total_volume: volume });
      expect((await theWorkout(p))?.ended_at).not.toBeNull();
      expect(await weights(p)).toEqual(sets);
    }
  };
  /** A works out offline while B deletes the workout it still sees as open. */
  const apart = async () => {
    const workout = await start(a);
    await log(a, workout, 1, 60);
    const wrong = await log(a, workout, 1, 999);
    await a.as((app) => app.sessions.removeSet(wrong));
    await sync(a, b);
    await b.as(async (app) => app.sessions.deleteWorkout((await theWorkout(b))!.id));
    await log(a, workout, 1, 70);
    await finish(a, workout);
    return workout;
  };

  it('finished here offline, before the delete is known: it comes back, and this phone says so once', async () => {
    await apart();
    await sync(b, a, b, a);
    await both(650, [60, 70]);
    expect(await kept(a)).toMatchObject([{ name: 'Push', finished: 'here' }]);
    expect(await kept(b)).toEqual([]);
    await a.as((app) => app.keep.keptWorkoutsTold());
    expect(await kept(a)).toEqual([]);
  });

  it('the finish uploads first: the phone that deleted it keeps it and says so', async () => {
    await apart();
    await sync(a, b, a, b);
    await both(650, [60, 70]);
    expect(await kept(a)).toEqual([]);
    expect(await kept(b)).toMatchObject([{ name: 'Push', finished: 'elsewhere' }]);
  });

  it('deleted again after it came back: that is final', async () => {
    await apart();
    await sync(b, a, b);
    await a.as(async (app) => app.sessions.deleteWorkout((await theWorkout(a))!.id));
    await sync(a, b, a, b);
    for (const p of [a, b]) expect((await theWorkout(p))?.deleted_at).not.toBeNull();
    expect(await kept(a)).toEqual([]);
  });

  it('deleted by someone who had seen it finished, while our answer got lost: stays deleted', async () => {
    const workout = await start(a);
    await log(a, workout, 1, 60);
    await sync(a, b);
    await finish(a, workout);
    time += MIN;
    await a.sync({ kind: 'reply-lost', n: 0 });
    await sync(b);
    expect((await theWorkout(b))?.ended_at).not.toBeNull();
    await b.as(async (app) => app.sessions.deleteWorkout((await theWorkout(b))!.id));
    await sync(b, a, b, a);
    for (const p of [a, b]) expect((await theWorkout(p))?.deleted_at).not.toBeNull();
    expect(await kept(a)).toEqual([]);
  });

  it('finished and then deleted on the same phone: stays deleted', async () => {
    const workout = await apart();
    await a.as((app) => app.sessions.deleteWorkout(workout));
    await sync(b, a, b, a);
    for (const p of [a, b]) expect((await theWorkout(p))?.deleted_at).not.toBeNull();
  });

  it('finished with nothing done: the delete stands', async () => {
    const workout = await start(a);
    await a.as((app) => app.sessions.addSet(workout, 1));
    await sync(a, b);
    await b.as(async (app) => app.sessions.deleteWorkout((await theWorkout(b))!.id));
    await finish(a, workout);
    await sync(b, a, b, a);
    for (const p of [a, b]) expect((await theWorkout(p))?.deleted_at).not.toBeNull();
    expect(await kept(a)).toEqual([]);
  });

  it('only the workout\'s delete had arrived, not the ones of its sets, when it was finished here: every set stays', async () => {
    const workout = await start(a);
    await log(a, workout, 1, 60);
    await sync(a, b);
    await b.as(async (app) => app.sessions.deleteWorkout((await theWorkout(b))!.id));
    time += MIN;
    // B's upload of the sets is lost on the way.
    await b.sync({ kind: 'request-lost', n: 1 });
    await sync(a);
    expect((await theWorkout(a))?.deleted_at).not.toBeNull();
    expect(await weights(a)).toEqual([60]);
    await finish(a, workout);
    time += HOUR;
    await sync(b, a, b, a);
    await both(300, [60]);
  });

  it('the same, and the finish uploads before the deletes of the sets', async () => {
    const workout = await start(a);
    await log(a, workout, 1, 60);
    await sync(a, b);
    await b.as(async (app) => app.sessions.deleteWorkout((await theWorkout(b))!.id));
    time += MIN;
    await b.sync({ kind: 'request-lost', n: 1 });
    await sync(a);
    await finish(a, workout);
    time += HOUR;
    await sync(a, b, a, b);
    await both(300, [60]);
  });

  it('the same, finished before anything of the delete was known here', async () => {
    const workout = await start(a);
    await log(a, workout, 1, 60);
    await sync(a, b);
    await b.as(async (app) => app.sessions.deleteWorkout((await theWorkout(b))!.id));
    time += MIN;
    await b.sync({ kind: 'request-lost', n: 1 });
    await finish(a, workout);
    await sync(a);
    time += HOUR;
    await sync(b, a, b);
    await both(300, [60]);
  });

  it.each(['a', 'b'] as const)('closed at any moment of the sync that puts it back (phone %s): still ends with the workout', async (who) => {
    for (let n = 0; n < 60; n += 1) {
      await reset();
      await apart();
      const [first, second] = who === 'a' ? [b, a] : [a, b];
      await sync(first);
      time += MIN;
      const whole = await second.sync({ kind: 'killed', n });
      await sync(second, first, second, first);
      await both(650, [60, 70]);
      if (whole) return;
    }
    throw new Error('the sync never got to its end');
  }, 60_000);
});

describe('a routine made while the other phone is downloading', () => {
  it('stays on the workout done with it', async () => {
    await a.as(async (app) => {
      const push = await app.templates.createTemplate('Push', '', 'intermediate');
      await app.templates.addExerciseToTemplate(push, 1, 2, 5, 8, 120);
      await finish(a, await app.sessions.startWorkout(push, 'Push'));
    });
    // B's routine page was read before A uploaded, its workout page after.
    const page = server.page.bind(server);
    let first = true;
    server.page = async (table, ...rest) => {
      if (table !== 'user_templates' || !first) {
        if (table === 'workout_logs' && first) await new Promise((r) => setTimeout(r, 20));
        return page(table, ...rest);
      }
      const rows = await page(table, ...rest);
      first = false;
      await a.sync();
      return rows;
    };
    await sync(b);
    await sync(b);
    const mine = await theWorkout(b);
    expect(mine?.template_id).not.toBeNull();
    await b.as((app) => app.sessions.updateWorkoutNotes(mine!.id, 'good'));
    await sync(b, a);
    expect((await onServer('workout_logs'))[0]).toMatchObject({ notes: 'good', template_id: expect.any(String) });
  });
});

describe('two phones, one open workout, no signal', () => {
  it('each logs sets, one with a clock 5 hours slow, and uploads arrive twice: nothing lost or doubled', async () => {
    const workout = await start(a);
    const shared = await log(a, workout, 1, 60);
    await sync(a, b);
    b.skew = -5 * HOUR;
    const onB = (await theWorkout(b))!.id;
    await a.as((app) => app.sessions.updateSet(shared, { reps: 6 }));
    await log(a, workout, 1, 70);
    await log(b, onB, 2, 100);
    const sharedOnB = await b.db.getFirstAsync<{ id: number }>('SELECT id FROM set_entries WHERE weight = 60');
    await b.as((app) => app.sessions.updateSet(sharedOnB!.id, { rpe: 9 }));
    await a.sync({ kind: 'sent-twice', n: 0 });
    await b.sync({ kind: 'reply-lost', n: 0 });
    await sync(b, a);
    await finish(a, workout);
    await sync(a, b, a);
    for (const p of [a, b]) {
      expect(await weights(p)).toEqual([60, 70, 100]);
      expect(await p.db.getFirstAsync('SELECT reps, rpe FROM set_entries WHERE weight = 60')).toEqual({ reps: 6, rpe: 9 });
      expect((await theWorkout(p))?.total_volume).toBe(60 * 6 + 70 * 5 + 100 * 5);
    }
  });
});

describe('signing in on a new phone', () => {
  it('shows no old news to someone who used the app before', async () => {
    const seen = (p: Phone) => p.as(async (app) => app.markWhatsNewSeen.mock.calls.length);
    await a.as((app) => app.profile.saveProfile({ name: 'Sam' }));
    await sync(a);
    await b.db.runAsync('DELETE FROM user_profile');
    const before = await seen(b);
    await sync(b);
    expect(await seen(b)).toBe(before + 1);
    // From then on this phone keeps its own count, so real news still shows.
    await sync(b);
    expect(await seen(b)).toBe(before + 1);
  });

  it('leaves a brand-new account to its own sign-up', async () => {
    await b.db.runAsync('DELETE FROM user_profile');
    const before = await b.as(async (app) => app.markWhatsNewSeen.mock.calls.length);
    await sync(b);
    expect(await b.as(async (app) => app.markWhatsNewSeen.mock.calls.length)).toBe(before);
  });
});
