import { describe, expect, it } from 'vitest';

import { filterInbox, inboxAppHref, inboxWebHref } from '@/contracts/inbox/items';
import { coachCan, coachInTheWay, coachNeeds, coachScopes, parseCoachLink, shapeCoachFriction, shapeCoachTraining, sharedText, sortCoached, STARTING_SCOPES, type CoachedPerson, type CoachTraining } from '@/contracts/people/coach';

const ID = 'c0000000-0000-4000-8000-000000000001';

describe('what a coach may see', () => {
  it('needs an active link and the scope, every time', () => {
    const scopes = ['view_training'];
    expect(coachCan({ status: 'active', scopes }, 'view_training')).toBe(true);
    expect(coachCan({ status: 'active', scopes }, 'view_friction')).toBe(false);
    expect(coachCan({ status: 'pending', scopes }, 'view_training')).toBe(false);
    expect(coachCan({ status: 'ended', scopes }, 'view_training')).toBe(false);
    expect(coachCan(null, 'view_training')).toBe(false);
  });

  it('drops scopes it does not know, and starts with stuck points off', () => {
    expect(coachScopes(['view_friction', 'view_photos', 'view_training', 'view_training'])).toEqual(['view_training', 'view_friction']);
    expect(coachScopes(null)).toEqual([]);
    expect(STARTING_SCOPES).toEqual(['view_training']);
  });

  it('never passes on anything beyond the listed fields', () => {
    const full = {
      week: 2,
      streakWeeks: 5,
      lastTrained: '2026-12-15T08:00:00Z',
      lastSynced: '2026-12-15T09:00:00Z',
      bodyweight: 80,
      plan: { name: 'PPL', week: 3, weeks: 8, weekDone: 2, weekScheduled: 4, finished: false, bodyTrend: { kg: 80 }, stepsGoal: 9000 },
      stalled: [{ exercise: 'Bench press', sessions: 4, best: '60 kg x 5', why: 'x', notes: 'sore shoulder' }],
      workouts: [{ id: '1', name: 'Push', date: '2026-12-15', minutes: 50, sets: 14, notes: 'private' }],
    };
    const text = JSON.stringify(shapeCoachTraining(full as CoachTraining));
    for (const secret of ['bodyweight', 'bodyTrend', 'stepsGoal', 'notes', 'private', 'sore']) expect(text).not.toContain(secret);
    expect(JSON.parse(text)).toMatchObject({ week: 2, plan: { weekDone: 2 }, workouts: [{ sets: 14 }] });
    expect(shapeCoachTraining({ ...full, plan: null } as CoachTraining).plan).toBeNull();
  });

  it('counts searches without case, and skips half-typed ones', () => {
    const search = (query: unknown) => ({ name: 'search_no_pick', props: { query } });
    expect(shapeCoachFriction([search('Landmine press'), search('landmine press '), search('la'), search(null), { name: 'workout_discarded', props: null }])).toEqual({
      searches: [{ query: 'Landmine press', times: 2 }],
      discarded: 1,
    });
  });
});

describe('coach links', () => {
  it('reads a row, or nothing', () => {
    expect(parseCoachLink({ id: ID, from_name: 'Chris', status: 'active', scopes: ['view_training'], answered_at: '2026-12-12T08:00:00Z' })).toEqual({
      id: ID,
      from_name: 'Chris',
      status: 'active',
      scopes: ['view_training'],
      since: '2026-12-12T08:00:00Z',
    });
    expect(parseCoachLink({ id: ID, from_name: 'Chris', status: 'odd', scopes: [] })).toBeNull();
    expect(parseCoachLink(null)).toBeNull();
  });

  it('says what is shared', () => {
    expect(sharedText({ status: 'pending', scopes: [] })).toBe('Waiting for your answer');
    expect(sharedText({ status: 'active', scopes: ['view_training', 'view_friction'] })).toBe('Sees your training and stuck points');
    expect(sharedText({ status: 'active', scopes: [] })).toBe('Sees nothing right now');
    expect(sharedText({ status: 'active', scopes: ['view_training', 'edit_plans', 'message'] })).toBe('Sees your training. Can suggest changes and write to you');
    expect(sharedText({ status: 'active', scopes: ['message'] })).toBe('Can write to you');
  });

  it('allows one coach at a time', () => {
    const link = (id: string, status: 'active' | 'pending') => ({ id, from_name: id, status, scopes: [], since: null });
    const [nora, dana] = [link('nora', 'active'), link('dana', 'pending')];
    expect(coachInTheWay([dana, nora], dana)).toBe(nora);
    expect(coachInTheWay([dana, nora], nora)).toBeNull();
    expect(coachInTheWay([dana], dana)).toBeNull();
  });

  it('puts whoever needs something first, then the last to train', () => {
    const lift = { exercise: 'Row', sessions: 4, best: '', why: '' };
    const p = (name: string, lastTrained: string | null, stalled = 0) =>
      ({ name, training: { lastTrained, stalled: Array(stalled).fill(lift) } }) as unknown as CoachedPerson;
    expect(sortCoached([p('Ana', '2026-12-01'), { ...p('Zoe', null), training: null }, p('Leo', '2026-12-20'), p('Sam', '2026-11-01', 1)]).map((x) => x.name)).toEqual(['Sam', 'Leo', 'Ana', 'Zoe']);
    expect(coachNeeds(p('Sam', null, 1).training)).toEqual({ title: 'Row has stalled', detail: '4 sessions' });
    expect(coachNeeds(p('Sam', null, 3).training)?.detail).toBe('and 2 more');
    expect(coachNeeds(null)).toBeNull();
  });

  it('opens from the inbox, and only to safe routes', () => {
    const invite = { kind: 'coach_invite', link: 'coach', data: { link: ID }, read_at: null };
    expect(inboxAppHref(invite)).toBe(`/(app)/coach/${ID}`);
    expect(inboxWebHref(invite)).toBe(`/coach/${ID}`);
    expect(inboxAppHref({ link: 'coach', data: { link: '../settings' } })).toBeNull();
    expect(inboxWebHref({ link: 'admin_person', data: { person: 'user_abc1' } })).toBe('/admin/people/user_abc1');
    expect(inboxWebHref({ kind: 'coach_update', link: 'admin_person', data: { person: 'user_abc1' } })).toBe('/coaching/user_abc1');
    expect(inboxWebHref({ link: 'admin_person', data: { person: 'x/../..' } })).toBeNull();
    expect(filterInbox([invite], 'coach')).toHaveLength(1);
  });
});
