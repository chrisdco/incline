/**
 * Friends: who is connected to whom, and what that allows (docs/decisions/FRIENDS.md).
 * The server (supabase/social.sql) decides and enforces; this file holds the
 * same words, states and limits for app and web. Other people are always named
 * by @handle here, never by account id.
 */
import { validateHandle } from './handle';
import { parsePhoto } from './media';
import { parseExercisePlan, type ExercisePlan } from './save';
import { isAccountVisibility, type AccountVisibility, type Viewer } from './visibility';

/** One direction. A follows B says nothing about B following A. */
export type FollowState = 'none' | 'requested' | 'following';

export interface Person {
  handle: string;
  name: string;
  account: AccountVisibility;
  /** Their photo's file (media.ts); none, or not for me. */
  photo?: string | null;
  /** Me towards them. */
  mine: FollowState;
  /** Them towards me: `requested` waits for my answer. */
  theirs: FollowState;
  /** I blocked them. Being blocked looks like not existing. */
  blocked: boolean;
}

export interface PersonPage extends Person {
  bio: string;
  banner?: string | null;
  /** null: they don't share it with me. */
  goal: string | null;
  workouts: number | null;
  followers: number | null;
  following: number | null;
}

export interface SocialMe {
  /** Friends is switched on: I can be found, and see others. */
  on: boolean;
  handle: string | null;
  findable: boolean;
  /** Followers also see workouts from before I switched it on. */
  shareOlder: boolean;
  /** Others may write under my workouts; one workout can still be set apart. */
  comments: boolean;
  /** When I switched it on (ms); null when unknown. */
  since: number | null;
  requests: number;
  followers: number;
  following: number;
}

export interface SharedSet {
  /** `working`, `drop`, `failure`… as in my own workouts. Warm-ups are never sent. */
  kind: string;
  weightKg: number;
  reps: number;
}
export interface SharedExercise {
  name: string;
  sets: number;
  /** Every set, only on the page of one workout. */
  list?: SharedSet[];
  /** Best set; kg, 0 for bodyweight. null when nothing was counted. */
  best: { weightKg: number; reps: number } | null;
  /** For saving it as a routine, only on the page of one workout. */
  plan?: ExercisePlan;
}
export interface SharedWorkout {
  id: string;
  handle: string;
  person: string;
  photo?: string | null;
  name: string;
  startedAt: string;
  minutes: number;
  volumeKg: number;
  sets: number;
  likes: number;
  /** By me. */
  liked: boolean;
  /** null: turned off. */
  comments: number | null;
  /** The workout it was first saved from, or itself; only on its own page. */
  origin?: string;
  exercises: SharedExercise[];
}

/** Mirrored in supabase/social.sql. */
export const SOCIAL_LIMITS = {
  /** After a no, asking again stays quiet this long. The asker keeps seeing "Requested". */
  askAgainDays: 7,
  /** New follows and requests in 24 hours. */
  followsPerDay: 50,
  searchMin: 2,
  searchMax: 20,
  page: 20,
} as const;

export function viewerOf(p: Pick<Person, 'mine'>): Viewer {
  return p.mine === 'following' ? 'follower' : 'signed_in';
}

export type FollowAction = 'follow' | 'unfollow' | 'unblock';

/** The one button that says where I stand with someone. */
export function followButton(p: Pick<Person, 'mine' | 'account' | 'blocked'>): { label: string; action: FollowAction; strong: boolean } {
  if (p.blocked) return { label: 'Unblock', action: 'unblock', strong: false };
  if (p.mine === 'following') return { label: 'Following', action: 'unfollow', strong: false };
  if (p.mine === 'requested') return { label: 'Requested', action: 'unfollow', strong: false };
  return { label: p.account === 'public' ? 'Follow' : 'Ask to follow', action: 'follow', strong: true };
}

/** What tapping "Following" or "Requested" asks first; null when nothing is lost. */
export function leaveQuestion(p: Pick<Person, 'mine' | 'account' | 'name'>): { title: string; body: string; confirm: string } | null {
  if (p.mine === 'requested') return { title: 'Take back your request?', body: `${p.name} isn't told.`, confirm: 'Take back' };
  if (p.mine !== 'following') return null;
  return {
    title: `Unfollow ${p.name}?`,
    body: p.account === 'private' ? `To see their workouts again you'd have to ask again. They aren't told.` : `They aren't told.`,
    confirm: 'Unfollow',
  };
}

/** The quiet line under a name in lists. */
export function personLine(p: Pick<Person, 'handle' | 'theirs'>): string {
  return `@${p.handle}${p.theirs === 'following' ? ' · follows you' : p.theirs === 'requested' ? ' · wants to follow you' : ''}`;
}

export type FollowResult = 'following' | 'requested' | 'gone' | 'limit' | 'off';
/** Said in a toast when a follow did not happen. */
export const FOLLOW_REFUSAL: Record<Extract<FollowResult, 'gone' | 'limit' | 'off'>, string> = {
  gone: 'This profile isn’t available any more.',
  limit: 'That’s a lot of people for one day. Try again tomorrow.',
  off: 'Turn on Friends first.',
};

export const REPORT_REASONS = [
  { id: 'harassment', label: 'Harassing me or someone else' },
  { id: 'inappropriate', label: 'Offensive name, text or workout' },
  { id: 'impersonation', label: 'Pretending to be someone' },
  { id: 'spam', label: 'Spam' },
  { id: 'other', label: 'Something else' },
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number]['id'];

/** What someone sends a friend so they can find each other. */
export function shareUsername(handle: string, webUrl: string): string {
  return `Follow me on Incline: I'm @${handle}\n${webUrl.replace(/\/$/, '')}/people/${handle}`;
}

/** Opening someone's profile while my own Friends is off: they may well exist. */
export const FRIENDS_OFF_COPY = { title: 'Friends is off', hint: 'Turn it on to see profiles and follow people.' } as const;

/** Asked before a private account goes public with Friends on; `waiting` people are let in at once. */
export function goPublicQuestion(waiting: number): { title: string; body: string; confirm: string } {
  const who = waiting === 1 ? ' 1 person waiting follows you right away.' : waiting > 1 ? ` ${waiting} people waiting follow you right away.` : '';
  return { title: 'Make your account public?', body: `Anyone on Incline can follow you without asking.${who}`, confirm: 'Make public' };
}

export const PEOPLE_LISTS = ['requests', 'followers', 'following', 'blocked'] as const;
export type PeopleList = (typeof PEOPLE_LISTS)[number];
export const PEOPLE_LIST_COPY: Record<PeopleList, { title: string; empty: string; hint: string }> = {
  requests: { title: 'Requests', empty: 'No requests', hint: 'People who ask to follow you wait here for your answer.' },
  followers: { title: 'Followers', empty: 'No followers yet', hint: 'They see the workouts you share.' },
  following: { title: 'Following', empty: 'Not following anyone yet', hint: 'Find people by name or @username.' },
  blocked: { title: 'Blocked', empty: 'Nobody is blocked', hint: 'You and someone you block can’t see or find each other.' },
};
export function isPeopleList(v: unknown): v is PeopleList {
  return typeof v === 'string' && (PEOPLE_LISTS as readonly string[]).includes(v);
}

// ---------- reading the server's answers ----------

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {});
const count = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const state = (v: unknown): FollowState => (v === 'requested' || v === 'following' ? v : 'none');

export function parsePerson(value: unknown): Person | null {
  const v = obj(value);
  if (typeof v.handle !== 'string' || !v.handle) return null;
  return {
    handle: v.handle,
    name: typeof v.name === 'string' && v.name.trim() ? v.name.trim() : `@${v.handle}`,
    // Anything unclear reads as the stricter one.
    account: isAccountVisibility(v.account) ? v.account : 'private',
    photo: parsePhoto(v.photo),
    mine: state(v.mine),
    theirs: state(v.theirs),
    blocked: v.blocked === true,
  };
}

export function parsePeople(value: unknown): Person[] {
  return Array.isArray(value) ? value.flatMap((p) => parsePerson(p) ?? []) : [];
}

export function parsePersonPage(value: unknown): PersonPage | null {
  const p = parsePerson(value);
  if (!p) return null;
  const v = obj(value);
  return {
    ...p,
    bio: typeof v.bio === 'string' ? v.bio : '',
    banner: parsePhoto(v.banner),
    goal: typeof v.goal === 'string' ? v.goal : null,
    workouts: count(v.workouts),
    followers: count(v.followers),
    following: count(v.following),
  };
}

export function parseSocialMe(value: unknown): SocialMe | null {
  const v = obj(value);
  if (typeof v.on !== 'boolean') return null;
  return {
    on: v.on,
    handle: typeof v.handle === 'string' ? v.handle : null,
    findable: v.findable !== false,
    shareOlder: v.share_older === true,
    comments: v.comments !== false,
    since: typeof v.since === 'string' ? Date.parse(v.since) || null : null,
    requests: count(v.requests) ?? 0,
    followers: count(v.followers) ?? 0,
    following: count(v.following) ?? 0,
  };
}

export function parseSharedWorkouts(value: unknown): SharedWorkout[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw) => {
    const v = obj(raw);
    if (typeof v.id !== 'string' || typeof v.handle !== 'string' || typeof v.started_at !== 'string') return [];
    const exercises = (Array.isArray(v.exercises) ? v.exercises : []).flatMap((r): SharedExercise[] => {
      const e = obj(r);
      if (typeof e.name !== 'string') return [];
      const reps = count(e.reps);
      const list = Array.isArray(e.list)
        ? e.list.map(obj).map((s) => ({ kind: typeof s.kind === 'string' ? s.kind : 'working', weightKg: count(s.weight) ?? 0, reps: count(s.reps) ?? 0 }))
        : null;
      const plan = parseExercisePlan(e.plan);
      return [{ name: e.name, sets: count(e.sets) ?? 0, best: reps ? { weightKg: count(e.weight) ?? 0, reps } : null, ...(list ? { list } : null), ...(plan ? { plan } : null) }];
    });
    return [{
      id: v.id,
      handle: v.handle,
      person: typeof v.person === 'string' && v.person.trim() ? v.person.trim() : `@${v.handle}`,
      photo: parsePhoto(v.photo),
      name: typeof v.name === 'string' && v.name.trim() ? v.name.trim() : 'Workout',
      startedAt: v.started_at,
      minutes: count(v.minutes) ?? 0,
      volumeKg: count(v.volume) ?? 0,
      sets: exercises.reduce((n, e) => n + e.sets, 0),
      likes: count(v.likes) ?? 0,
      liked: v.liked === true,
      comments: count(v.comments),
      ...(typeof v.origin === 'string' ? { origin: v.origin } : null),
      exercises,
    }];
  });
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** A workout id from a route, or null: anything else never reaches the server. */
export function routeWorkoutId(value: unknown): string | null {
  return typeof value === 'string' && UUID.test(value) ? value.toLowerCase() : null;
}

/** A handle from a route or an inbox note, or null: it goes into a URL and a query. */
export function routeHandle(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const v = validateHandle(value);
  return v.ok ? v.handle : null;
}
