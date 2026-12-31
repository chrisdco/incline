import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { inboxAppHref, inboxGroupOf, inboxWebHref } from '@/contracts/inbox/items';
import { followButton, goPublicQuestion, leaveQuestion, parsePerson, parsePersonPage, parseSharedWorkouts, routeHandle, shareUsername, SOCIAL_LIMITS, viewerOf, type FollowState } from '@/contracts/social/people';
import { ACCOUNT_VISIBILITIES, AUDIENCES, canSee, DEFAULT_VISIBILITY, SECTION_KEYS, type AccountVisibility, type Audience, type Viewer } from '@/contracts/social/visibility';

const read = (f: string) => readFileSync(path.resolve(__dirname, '../../../supabase', f), 'utf8');

describe('friends: the server and the app agree', () => {
  it('the server is tested against every answer canSee gives', () => {
    const rows = [...read('tests/social-access.sql').matchAll(/^ {4}\('(\w+)', '(\w+)', '(\w+)', (?:null|'(\w+)'), (true|false)\)/gm)];
    expect(new Set(rows.map((r) => r.slice(1, 5).join())).size).toBe(3 * ACCOUNT_VISIBILITIES.length * AUDIENCES.length * (AUDIENCES.length + 1));
    for (const [, viewer, account, section, item, ok] of rows)
      expect(canSee(viewer as Viewer, account as AccountVisibility, section as Audience, item as Audience | undefined), `${viewer} ${account} ${section} ${item}`).toBe(ok === 'true');
  });

  it('defaults and limits are the same numbers on the server', () => {
    const sql = read('social.sql');
    const followers = sql.match(/p_section in \(([^)]+)\) then 'followers'/)![1]!.match(/\w+/g)!;
    expect(followers.sort()).toEqual(SECTION_KEYS.filter((k) => DEFAULT_VISIBILITY[k] === 'followers').sort());
    expect(sql).toContain(`interval '${SOCIAL_LIMITS.askAgainDays} days'`);
    expect(sql).toContain(`interval '24 hours') >= ${SOCIAL_LIMITS.followsPerDay} then return 'limit'`);
    expect(sql).toContain(`limit ${SOCIAL_LIMITS.searchMax}) m`);
  });
});

describe('friends: what the button says', () => {
  const at = (mine: FollowState, account: AccountVisibility = 'private', blocked = false) => followButton({ mine, account, blocked }).label;
  it('names where I stand with someone', () => {
    expect([at('none'), at('none', 'public'), at('requested'), at('following'), at('following', 'public', true)]).toEqual(['Ask to follow', 'Follow', 'Requested', 'Following', 'Unblock']);
    expect(viewerOf({ mine: 'requested' })).toBe('signed_in');
    expect(viewerOf({ mine: 'following' })).toBe('follower');
  });
  it('asks before something is lost', () => {
    expect(leaveQuestion({ mine: 'none', account: 'private', name: 'Mia' })).toBeNull();
    expect(leaveQuestion({ mine: 'following', account: 'private', name: 'Mia' })?.body).toContain('ask again');
  });
});

describe('friends: reading what the server sent', () => {
  it('unclear means private, not following and not shared', () => {
    expect(parsePerson({ handle: 'mia', account: 'x', mine: 'x' })).toEqual({ handle: 'mia', name: '@mia', photo: null, account: 'private', mine: 'none', theirs: 'none', blocked: false });
    expect(parsePerson({ name: 'Mia' })).toBeNull();
    expect(parsePersonPage({ handle: 'mia', workouts: null, goal: null })).toMatchObject({ workouts: null, goal: null, bio: '' });
  });
  it('drops broken workouts and keeps bodyweight sets', () => {
    const [w, ...rest] = parseSharedWorkouts([{ id: 'a', handle: 'leo', started_at: '2026-12-30T10:00:00Z', exercises: [{ name: 'Pull up', sets: 3, weight: null, reps: 8 }, { sets: 1 }] }, { id: 'b' }]);
    expect(rest).toEqual([]);
    expect(w).toMatchObject({ name: 'Workout', person: '@leo', sets: 3, exercises: [{ name: 'Pull up', best: { weightKg: 0, reps: 8 } }] });
  });
  it('notes open the person or the requests, and never a made-up route', () => {
    expect(inboxGroupOf('follow_request')).toBe('friends');
    expect(inboxAppHref({ link: 'follow_requests', data: null })).toBe('/(app)/people/list/requests');
    expect(inboxAppHref({ link: 'person', data: { handle: 'leo.lifts' } })).toBe('/(app)/people/leo.lifts');
    expect(inboxWebHref({ link: 'person', data: { handle: 'leo.lifts' } })).toBe('/people/leo.lifts');
    expect(inboxAppHref({ link: 'person', data: { handle: '../settings' } })).toBeNull();
    expect(routeHandle('@Leo.Lifts')).toBe('leo.lifts');
  });
});

describe('friends: finding each other', () => {
  it('shares a username with a link that opens that person', () => {
    const text = shareUsername('sam_lifts', 'https://incline.example/');
    expect(text).toContain('@sam_lifts');
    expect(routeHandle(text.split('/people/')[1])).toBe('sam_lifts');
    expect(text).toContain('https://incline.example/people/');
  });

  it('says who is let in before an account goes public', () => {
    expect(goPublicQuestion(0).body).not.toContain('waiting');
    expect(goPublicQuestion(1).body).toContain('1 person waiting follows you');
    expect(goPublicQuestion(3).body).toContain('3 people waiting follow you');
  });
});
