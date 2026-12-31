import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

import { DEFAULT_TIER, featureFlag, isTier, resolveAccess, type AccessRow, type ClientAccess, type FeatureKey, type Tier } from '../_shared/contracts/access/features.ts';
import {
  INVITE_PROFILE_KEY,
  inviteErrorFrom,
  inviteFromClerk,
  parseNewInvite,
  parseStartingDefaults,
  type Invite,
  type InviteError,
} from '../_shared/contracts/access/invites.ts';
import { canEditPerson, clerkPerson, isSwitchable, keepHiddenKeys, parsePersonEdit, SWITCHABLE, type Person } from '../_shared/contracts/access/people.ts';
import { coachCan, coachScopes, FRICTION_DAYS, shapeCoachFriction, type CoachedPerson, type CoachingOf, type CoachInviteResult, type CoachView } from '../_shared/contracts/people/coach.ts';
import { parseSuggestionDraft } from '../_shared/contracts/people/suggestions.ts';
import { parseReply, isUuid, type AdminThread, type ThreadMessage } from '../_shared/contracts/people/threads.ts';
import { loadAccess } from '../_shared/edge/access.ts';
import { adminKeyUser, adminTier } from '../_shared/edge/admin.ts';
import { verifyBearerSub } from '../_shared/edge/auth.ts';
import { clerkApi } from '../_shared/edge/clerk.ts';
import { coachTraining } from '../incline-mcp/data.ts';
import { coachRoutine, coachRoutines, sentSuggestions, suggestChanges } from './coach-routines.ts';

/**
 * People and access (docs/decisions/PEOPLE.md, ACCESS.md).
 *
 *   GET  /me                        → { ok, access: { status, features }, starting, admin, coaches }
 *   GET  /admin/people              → { ok, people, switchedOff }     owner and staff
 *   POST /admin/people/:id          PersonEdit → { ok }
 *   POST /admin/people/:id/coach    → { ok, result }                ask to coach them
 *   GET  /coach                     → { ok, people }                everyone the caller coaches or asked
 *   GET  /coach/:id                 → { ok, person, name, … }       only what they share with the caller
 *   GET  /coach/:id/routines/:rid   → { ok, routine }            for the editor, if they allow suggesting
 *   POST /coach/:id/routines/:rid   SuggestionDraft → { ok, result }
 *   POST /admin/switches            { key, off } → { ok }             owner only
 *   GET  /admin/messages            → { ok, threads }                 waiting first
 *   GET  /admin/messages/:id        → { ok, thread, messages }
 *   POST /admin/messages/:id        { id, body } → { ok }             reply as Incline
 *   POST /admin/messages/:id/closed { closed } → { ok }
 *   GET  /admin/invites             → { ok, invites, profiles }
 *   POST /admin/invites             { email, profile_id } → { ok, invite }
 *   POST /admin/invites/:id/revoke  → { ok }
 *
 * The client uses `access` only to hide what is off; every function still
 * checks for itself. `starting` fills in onboarding. Tier, profile and notes
 * stay on the server. The admin routes serve the web People page: access and
 * counts, never anyone's training (that needs a coach link).
 */
const WEB_URL = (Deno.env.get('INCLINE_WEB_URL')?.trim() || 'https://incline-web.vercel.app').replace(/\/$/, '');

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

let admin: SupabaseClient | null = null;
function serviceClient(): SupabaseClient | null {
  if (admin) return admin;
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return null;
  admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return admin;
}

async function disabledFlags(db: SupabaseClient): Promise<string[] | null> {
  const { data, error } = await db.from('ai_flags').select('key').eq('disabled', true);
  return error ? null : ((data ?? []) as { key: string }[]).map((r) => r.key);
}

async function me(db: SupabaseClient, userId: string): Promise<Response> {
  const flags = await disabledFlags(db);
  if (!flags) return json(500, { ok: false, error: 'unavailable' });
  const access = await loadAccess(db, userId, flags);
  if (access === 'unavailable') return json(500, { ok: false, error: 'unavailable' });
  const answer: ClientAccess = { status: access.status, features: access.features };
  // A failed read only means onboarding starts from the app's own defaults, or a menu without Coaching.
  const [{ data }, links] = await Promise.all([
    db.from('account_access').select('profile:access_profiles(defaults)').eq('user_id', userId).maybeSingle(),
    access.features.includes('coach.others')
      ? db.from('relationships').select('id', { count: 'exact', head: true }).eq('from_user', userId).eq('kind', 'coach').neq('status', 'ended')
      : null,
  ]);
  const defaults = (data as unknown as { profile: { defaults?: unknown } | null } | null)?.profile?.defaults;
  return json(200, { ok: true, access: answer, starting: parseStartingDefaults(defaults), admin: access.status === 'active' && (access.tier === 'owner' || access.tier === 'staff'), coaches: (links?.count ?? 0) > 0 });
}

type StoredAccess = AccessRow & { user_id: string; profile_id: string | null };

const ACCESS_COLUMNS =
  'user_id, tier, status, features_on, features_off, ai_multiplier, profile_id, profile:access_profiles(tier, features_on, features_off)';

/** How many rows each person has. */
function tally(rows: { user_id: string; requests?: number }[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of rows) out.set(r.user_id, (out.get(r.user_id) ?? 0) + (r.requests === undefined ? 1 : Number(r.requests) || 0));
  return out;
}

async function listPeople(db: SupabaseClient, actor: { id: string; tier: Tier }): Promise<Response> {
  const weekAgo = new Date(Date.now() - 6 * 86_400_000).toISOString().slice(0, 10);
  const [clerk, rows, usage, open, flags, links] = await Promise.all([
    clerkApi('/users?limit=200&order_by=-last_active_at'),
    db.from('account_access').select(ACCESS_COLUMNS),
    db.from('ai_usage_daily').select('user_id, requests').gte('day', weekAgo),
    db.from('threads').select('user_id').eq('status', 'open'),
    disabledFlags(db),
    db.from('relationships').select('id, to_user, status, scopes').eq('from_user', actor.id).eq('kind', 'coach').neq('status', 'ended'),
  ]);
  if (clerk?.status !== 200 || !Array.isArray(clerk.body) || rows.error || usage.error || open.error || links.error || !flags) {
    return json(502, { ok: false, error: 'unavailable' });
  }
  const access = new Map((rows.data as unknown as StoredAccess[]).map((r) => [r.user_id, r]));
  const ai = tally(usage.data as { user_id: string; requests: number }[]);
  const coaching = new Map(
    (links.data as { id: string; to_user: string; status: CoachingOf['status']; scopes: string[] }[]).map((l): [string, CoachingOf] => [
      l.to_user,
      { id: l.id, status: l.status, scopes: coachScopes(l.scopes) },
    ]),
  );
  const waiting = tally(open.data as { user_id: string }[]);
  const people = clerk.body.map(clerkPerson).flatMap((p): Person[] => {
    if (!p) return [];
    const row = access.get(p.id) ?? null;
    const a = resolveAccess(row, flags);
    return [
      {
        ...p,
        tier: a.tier,
        ownTier: isTier(row?.tier) ? row.tier : DEFAULT_TIER,
        status: a.status,
        profileId: row?.profile_id ?? null,
        on: (row?.features_on ?? []).filter(isSwitchable) as FeatureKey[],
        off: (row?.features_off ?? []).filter(isSwitchable) as FeatureKey[],
        features: a.features,
        aiWeek: ai.get(p.id) ?? 0,
        waiting: waiting.get(p.id) ?? 0,
        coaching: coaching.get(p.id) ?? null,
        editable: canEditPerson(actor, { id: p.id, tier: a.tier }),
      },
    ];
  });
  return json(200, { ok: true, people, switchedOff: SWITCHABLE.map((s) => s.key).filter((k) => flags.includes(featureFlag(k))), owner: actor.tier === 'owner', me: actor.id });
}

async function editPerson(db: SupabaseClient, actor: { id: string; tier: Tier }, id: string, body: unknown): Promise<Response> {
  const edit = parsePersonEdit(body);
  if (!edit) return json(400, { ok: false, error: 'invalid' });
  const { data, error } = await db.from('account_access').select(ACCESS_COLUMNS).eq('user_id', id).maybeSingle();
  if (error) return json(500, { ok: false, error: 'unavailable' });
  const row = data as unknown as StoredAccess | null;
  if (!canEditPerson(actor, { id, tier: resolveAccess(row).tier })) return json(403, { ok: false, error: 'forbidden' });
  if (!row) {
    // Never signed in since access rows exist: make sure it is a real account before adding one.
    const user = await clerkApi(`/users/${encodeURIComponent(id)}`);
    if (user?.status !== 200) return json(user?.status === 404 ? 404 : 502, { ok: false, error: user?.status === 404 ? 'not_found' : 'unavailable' });
  }
  const change = {
    profile_id: edit.profileId,
    status: edit.status,
    features_on: keepHiddenKeys(edit.on, row?.features_on ?? null),
    features_off: keepHiddenKeys(edit.off, row?.features_off ?? null),
    updated_at: new Date().toISOString(),
  };
  const saved = row
    ? await db.from('account_access').update(change).eq('user_id', id)
    : await db.from('account_access').insert({ user_id: id, note: 'added on the People page', ...change });
  if (saved.error) return json(saved.error.code === '23503' ? 400 : 500, { ok: false, error: saved.error.code === '23503' ? 'invalid' : 'unavailable' });
  return json(200, { ok: true });
}

/** Coaching others has its own switch (`coach.others`); being coached needs none. */
async function mayCoach(db: SupabaseClient, userId: string): Promise<boolean> {
  const flags = await disabledFlags(db);
  const access = flags && (await loadAccess(db, userId, flags));
  return !!access && access !== 'unavailable' && access.features.includes('coach.others');
}

/** Ask someone to be coached. They choose what is shared, or say no. */
async function inviteToCoach(db: SupabaseClient, actorId: string, id: string): Promise<Response> {
  if (id === actorId) return json(400, { ok: false, error: 'invalid' });
  const [user, mine, profile] = await Promise.all([
    clerkApi(`/users/${encodeURIComponent(id)}`),
    clerkApi(`/users/${encodeURIComponent(actorId)}`),
    db.from('profiles').select('name').eq('user_id', actorId).is('deleted_at', null).maybeSingle(),
  ]);
  if (user?.status !== 200) return json(user?.status === 404 ? 404 : 502, { ok: false, error: user?.status === 404 ? 'not_found' : 'unavailable' });
  const name = (profile.data as { name: string | null } | null)?.name?.trim() || clerkPerson(mine?.body)?.name;
  // They have to know who is asking.
  if (!name) return json(409, { ok: false, error: 'no_name' });
  const { data, error } = await db.rpc('coach_invite', { p_from: actorId, p_to: id, p_name: name });
  return error ? json(500, { ok: false, error: 'unavailable' }) : json(200, { ok: true, result: data as CoachInviteResult });
}

const COACH_ROW = 'id, to_user, status, scopes, created_at, answered_at';
type CoachRow = { id: string; to_user: string; status: CoachingOf['status']; scopes: string[]; created_at: string; answered_at: string | null };
/** Each one costs a full read of their training; more than this needs a stored summary. */
const MAX_COACHED = 30;

/** Everyone the caller coaches or has asked. Someone's training is read only where they share it. */
async function listCoached(db: SupabaseClient, coachId: string): Promise<Response> {
  const { data, error } = await db
    .from('relationships')
    .select(COACH_ROW)
    .eq('from_user', coachId)
    .eq('kind', 'coach')
    .neq('status', 'ended')
    .order('created_at', { ascending: false })
    .limit(MAX_COACHED);
  if (error) return json(500, { ok: false, error: 'unavailable' });
  const rows = data as CoachRow[];
  const name = await names(db, rows.map((r) => r.to_user));
  const people = await Promise.all(
    rows.map(async (r): Promise<CoachedPerson> => ({
      id: r.id,
      person: r.to_user,
      name: name.get(r.to_user) ?? 'No name yet',
      status: r.status,
      scopes: coachScopes(r.scopes),
      since: r.answered_at ?? r.created_at,
      // One person's training failing leaves the others readable.
      training: coachCan(r, 'view_training') ? await coachTraining(db, r.to_user).catch(() => null) : null,
    })),
  );
  return json(200, { ok: true, people });
}

/** Their link to the caller, read fresh each time. null: none. */
async function activeLink(db: SupabaseClient, coachId: string, id: string): Promise<CoachRow | null> {
  const { data, error } = await db
    .from('relationships')
    .select(COACH_ROW)
    .eq('from_user', coachId)
    .eq('to_user', id)
    .eq('kind', 'coach')
    .eq('status', 'active')
    .maybeSingle();
  if (error) throw new Error('link');
  return data as CoachRow | null;
}

const couldNot = (where: string, err: unknown) => {
  console.error(where, err instanceof Error ? err.message : 'failed');
  return json(500, { ok: false, error: 'unavailable' });
};

/** One of their routines for the editor, or the coach's changes to it. Both need their yes to suggesting. */
async function coachedRoutine(db: SupabaseClient, coachId: string, id: string, routine: string, send: { body: unknown } | null): Promise<Response> {
  try {
    const link = await activeLink(db, coachId, id);
    if (!coachCan(link, 'edit_plans')) return json(404, { ok: false, error: 'not_found' });
    if (send) {
      const draft = parseSuggestionDraft(send.body);
      return draft ? json(200, { ok: true, result: await suggestChanges(db, coachId, id, routine, draft) }) : json(400, { ok: false, error: 'invalid' });
    }
    const [name, found] = await Promise.all([names(db, [id]), coachRoutine(db, coachId, id, routine, coachCan(link, 'view_training'))]);
    return found ? json(200, { ok: true, routine: { ...found, person: name.get(id) ?? 'No name yet' } }) : json(404, { ok: false, error: 'not_found' });
  } catch (err) {
    return couldNot('coached routine', err);
  }
}

/** What this person shares with the caller. The link decides; being the owner doesn't. */
async function coachView(db: SupabaseClient, coachId: string, id: string): Promise<Response> {
  try {
    const link = await activeLink(db, coachId, id);
    if (!link) return json(404, { ok: false, error: 'not_found' });
    const since = new Date(Date.now() - FRICTION_DAYS * 86_400_000).toISOString();
    const [name, training, events, routines, sent] = await Promise.all([
      names(db, [id]),
      coachCan(link, 'view_training') ? coachTraining(db, id) : null,
      coachCan(link, 'view_friction')
        ? db.from('app_events').select('name, props').eq('user_id', id).in('name', ['search_no_pick', 'workout_discarded']).gte('at', since).limit(1000)
        : null,
      coachCan(link, 'edit_plans') ? coachRoutines(db, id) : null,
      sentSuggestions(db, link.id),
    ]);
    if (events?.error) throw new Error('events');
    const view: CoachView = {
      id: link.id,
      person: id,
      name: name.get(id) ?? 'No name yet',
      status: link.status,
      scopes: coachScopes(link.scopes),
      since: link.answered_at ?? link.created_at,
      training,
      friction: events ? shapeCoachFriction(events.data as { name: string; props: unknown }[]) : null,
      routines,
      sent,
    };
    return json(200, { ok: true, ...view });
  } catch (err) {
    return couldNot('coach view', err);
  }
}

/** Off for everyone, whatever their profile says (`ai_flags`, ACCESS.md). */
async function setSwitch(db: SupabaseClient, body: unknown): Promise<Response> {
  const b = (body ?? {}) as { key?: unknown; off?: unknown };
  if (!isSwitchable(b.key) || typeof b.off !== 'boolean') return json(400, { ok: false, error: 'invalid' });
  const { error } = await db
    .from('ai_flags')
    .upsert({ key: featureFlag(b.key), disabled: b.off, note: 'People page', updated_at: new Date().toISOString() }, { onConflict: 'key' });
  return error ? json(500, { ok: false, error: 'unavailable' }) : json(200, { ok: true });
}

const ADMIN_THREAD = 'id, user_id, topic, subject, context, status, created_at, updated_at';
type ThreadRow = Omit<AdminThread, 'name' | 'last'>;

async function names(db: SupabaseClient, ids: string[]): Promise<Map<string, string | null>> {
  const { data } = await db.from('profiles').select('user_id, name').in('user_id', [...new Set(ids)]);
  return new Map(((data ?? []) as { user_id: string; name: string | null }[]).map((r) => [r.user_id, r.name?.trim() || null]));
}

/** Waiting for a reply first (the longest wait on top), then the rest by last activity. */
async function listThreads(db: SupabaseClient): Promise<Response> {
  const columns = `${ADMIN_THREAD}, thread_messages(body)`;
  const last = { referencedTable: 'thread_messages', ascending: false };
  const [open, rest] = await Promise.all([
    db.from('threads').select(columns).eq('status', 'open').order('updated_at').limit(100).order('seq', last).limit(1, last),
    db.from('threads').select(columns).neq('status', 'open').order('updated_at', { ascending: false }).limit(50).order('seq', last).limit(1, last),
  ]);
  if (open.error || rest.error) return json(500, { ok: false, error: 'unavailable' });
  const rows = [...open.data, ...rest.data] as unknown as (ThreadRow & { thread_messages: { body: string }[] })[];
  const name = await names(db, rows.map((r) => r.user_id));
  const threads = rows.map(({ thread_messages, ...t }): AdminThread => ({ ...t, name: name.get(t.user_id) ?? null, last: thread_messages[0]?.body ?? '' }));
  return json(200, { ok: true, threads });
}

async function readThread(db: SupabaseClient, actorId: string, id: string): Promise<Response> {
  const [thread, messages] = await Promise.all([
    db.from('threads').select(ADMIN_THREAD).eq('id', id).maybeSingle(),
    db.from('thread_messages').select('id, thread_id, seq, from_team, body, created_at').eq('thread_id', id).order('seq', { ascending: false }).limit(500),
    // Opened: the next message from this person is worth a new note.
    db.from('inbox_items').update({ read_at: new Date().toISOString() }).eq('user_id', actorId).eq('kind', 'message_new').eq('data->>thread', id).is('read_at', null),
  ]);
  if (thread.error || messages.error) return json(500, { ok: false, error: 'unavailable' });
  if (!thread.data) return json(404, { ok: false, error: 'not_found' });
  const row = thread.data as ThreadRow;
  const name = await names(db, [row.user_id]);
  return json(200, { ok: true, thread: { ...row, name: name.get(row.user_id) ?? null }, messages: (messages.data as ThreadMessage[]).reverse() });
}

async function replyToThread(db: SupabaseClient, actorId: string, id: string, body: unknown): Promise<Response> {
  const reply = parseReply(body);
  if (!reply) return json(400, { ok: false, error: 'invalid' });
  const { data, error } = await db.rpc('thread_reply', { p_thread: id, p_id: reply.id, p_body: reply.body, p_author: actorId });
  if (error) return json(500, { ok: false, error: 'unavailable' });
  return data ? json(200, { ok: true }) : json(404, { ok: false, error: 'not_found' });
}

/** Done without a reply, or opened again. A new message from the person opens it too. */
async function closeThread(db: SupabaseClient, id: string, body: unknown): Promise<Response> {
  const closed = (body as { closed?: unknown } | null)?.closed;
  if (typeof closed !== 'boolean') return json(400, { ok: false, error: 'invalid' });
  const { error } = await db.from('threads').update({ status: closed ? 'closed' : 'open' }).eq('id', id);
  return error ? json(500, { ok: false, error: 'unavailable' }) : json(200, { ok: true });
}

async function listInvites(db: SupabaseClient): Promise<Response> {
  const [clerk, profiles] = await Promise.all([
    clerkApi('/invitations?limit=100&order_by=-created_at'),
    db.from('access_profiles').select('id, name, tier, features_on, features_off, note').order('name'),
  ]);
  if (clerk?.status !== 200 || !Array.isArray(clerk.body) || profiles.error) return json(502, { ok: false, error: 'unavailable' });
  const invites = clerk.body.map(inviteFromClerk).filter((i): i is Invite => i !== null);
  return json(200, { ok: true, invites, profiles: profiles.data });
}

async function createInvite(db: SupabaseClient, body: unknown): Promise<Response> {
  const fail = (status: number, error: InviteError) => json(status, { ok: false, error });
  const input = parseNewInvite(body);
  if (!input) return fail(400, 'invalid');
  const { data: profile, error } = await db.from('access_profiles').select('id').eq('id', input.profileId).maybeSingle();
  if (error) return fail(500, 'unavailable');
  if (!profile) return fail(400, 'invalid');
  const res = await clerkApi('/invitations', {
    method: 'POST',
    body: { email_address: input.email, public_metadata: { [INVITE_PROFILE_KEY]: input.profileId }, redirect_url: `${WEB_URL}/join`, notify: true },
  });
  if (!res) return fail(502, 'unavailable');
  const invite = res.status === 200 || res.status === 201 ? inviteFromClerk(res.body) : null;
  return invite ? json(200, { ok: true, invite }) : fail(409, inviteErrorFrom(res.status, res.body));
}

async function revokeInvite(id: string): Promise<Response> {
  const res = await clerkApi(`/invitations/${encodeURIComponent(id)}/revoke`, { method: 'POST' });
  return res?.status === 200 ? json(200, { ok: true }) : json(409, { ok: false, error: 'unavailable' });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const db = serviceClient();
  if (!db) return json(500, { ok: false, error: 'unavailable' });
  const userId = (await verifyBearerSub(req)) ?? (await adminKeyUser(req, db));
  if (!userId) return json(401, { ok: false, error: 'unauthorized' });
  const path = new URL(req.url).pathname.replace(/^.*?\/people/, '').replace(/\/+$/, '') || '/me';
  if (req.method === 'GET' && path === '/me') return me(db, userId);

  const coached = path.match(/^\/coach\/(user_[A-Za-z0-9]+)$/);
  if (req.method === 'GET' && (coached || path === '/coach')) {
    if (!(await mayCoach(db, userId))) return json(404, { ok: false, error: 'not_found' });
    return coached ? coachView(db, userId, coached[1]) : listCoached(db, userId);
  }

  const [, whose, routine] = path.match(/^\/coach\/(user_[A-Za-z0-9]+)\/routines\/([^/]+)$/) ?? [];
  if (whose && isUuid(routine) && (req.method === 'GET' || req.method === 'POST')) {
    if (!(await mayCoach(db, userId))) return json(404, { ok: false, error: 'not_found' });
    return coachedRoutine(db, userId, whose, routine, req.method === 'POST' ? { body: await req.json().catch(() => null) } : null);
  }

  const tier = path.startsWith('/admin') ? await adminTier(db, userId) : null;
  if (tier) {
    const actor = { id: userId, tier };
    if (req.method === 'GET' && path === '/admin/people') return listPeople(db, actor);
    const person = path.match(/^\/admin\/people\/(user_[A-Za-z0-9]+)$/);
    if (req.method === 'POST' && person) return editPerson(db, actor, person[1], await req.json().catch(() => null));
    const toCoach = path.match(/^\/admin\/people\/(user_[A-Za-z0-9]+)\/coach$/);
    if (req.method === 'POST' && toCoach && (await mayCoach(db, userId))) return inviteToCoach(db, userId, toCoach[1]);
    if (req.method === 'POST' && path === '/admin/switches' && tier === 'owner') return setSwitch(db, await req.json().catch(() => null));
    if (req.method === 'GET' && path === '/admin/messages') return listThreads(db);
    const [, threadId, closing] = path.match(/^\/admin\/messages\/([^/]+)(\/closed)?$/) ?? [];
    if (isUuid(threadId)) {
      if (req.method === 'GET' && !closing) return readThread(db, userId, threadId);
      if (req.method === 'POST') {
        const body = await req.json().catch(() => null);
        return closing ? closeThread(db, threadId, body) : replyToThread(db, userId, threadId, body);
      }
    }
    if (req.method === 'GET' && path === '/admin/invites') return listInvites(db);
    if (req.method === 'POST' && path === '/admin/invites') return createInvite(db, await req.json().catch(() => null));
    const revoke = path.match(/^\/admin\/invites\/(inv_[A-Za-z0-9]+)\/revoke$/);
    if (req.method === 'POST' && revoke) return revokeInvite(revoke[1]);
  }
  // Not an admin and no such route look the same.
  return json(404, { ok: false, error: 'not_found' });
});
