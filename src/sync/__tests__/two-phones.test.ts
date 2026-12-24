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
beforeEach(async () => {
  time = Date.UTC(2026, 5, 1, 9);
  server = new ModelServer();
  for (const p of [a, b]) {
    await p.wipe();
    // What a signed-in phone has: without a name the pull starts over from the profile.
    await p.db.runAsync("INSERT OR IGNORE INTO user_profile (id, name, goal, unit, experience_level, onboarding_completed, uuid) VALUES (1, 'P', 'build_muscle', 'metric', 'intermediate', 1, ?)", `profile-${p.name}`);
  }
});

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

  it('finished here offline, before the delete is known: the delete wins, the same on both phones', async () => {
    const workout = await start(a);
    await log(a, workout, 1, 60);
    await sync(a, b);
    await b.as(async (app) => app.sessions.deleteWorkout((await theWorkout(b))!.id));
    await sync(b);
    await log(a, workout, 1, 70);
    await finish(a, workout);
    await sync(a, b, a, b);
    for (const p of [a, b]) expect((await theWorkout(p))?.deleted_at).not.toBeNull();
    // Still on the phone that did it, only marked deleted.
    expect((await a.db.getAllAsync('SELECT id FROM set_entries WHERE completed = 1')).length).toBe(2);
  });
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
