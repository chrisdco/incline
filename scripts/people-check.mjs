#!/usr/bin/env node
/**
 * People and invitations from a terminal (docs/decisions/PEOPLE.md), for checks; the
 * owner normally uses /admin/people on the web.
 *
 *   node scripts/people-check.mjs list
 *   node scripts/people-check.mjs people      who has an account and what they can use (ids, no emails)
 *   node scripts/people-check.mjs try-edit <user id>   test accounts only: pause, then put back what was there
 *   node scripts/people-check.mjs self-test   invite a Clerk test address (no email is sent), then cancel it;
 *                                             switch workout notes off for everyone and back on
 *   node scripts/people-check.mjs messages <thread id>   read, close, open and answer a thread made for the test
 *   node scripts/people-check.mjs coach <user id>   what the owner sees of someone they coach: counts, never the training itself
 *
 * Auth: the service role key, read through the logged-in Supabase CLI and
 * sent only to our own people function (`x-incline-admin`). Never printed.
 */
import { spawnSync } from 'node:child_process';

const REF = process.env.SUPABASE_PROJECT_REF ?? 'hgzihfjzfwdemjaeledc';
const BASE = `https://${REF}.supabase.co/functions/v1/people`;

function keys() {
  const win = process.platform === 'win32';
  const r = spawnSync(win ? 'npx.cmd' : 'npx', ['supabase', 'projects', 'api-keys', '--project-ref', REF, '-o', 'json'], { encoding: 'utf8', shell: win });
  if (r.status !== 0) throw new Error('supabase CLI failed (run `npx supabase login`)');
  const list = JSON.parse(r.stdout.slice(r.stdout.indexOf('[')));
  const key = (name) => list.find((k) => k.name === name)?.api_key;
  if (!key('service_role') || !key('anon')) throw new Error('service_role / anon key not listed');
  return { service: key('service_role'), anon: key('anon') };
}

const auth = keys();
async function call(path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'x-incline-admin': auth.service, apikey: auth.anon, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, ...(await res.json().catch(() => ({}))) };
}

const [cmd = 'list', target] = process.argv.slice(2);
const listed = await call('/admin/invites');
if (listed.status !== 200) {
  console.log('FAIL list', listed.status, listed.error);
  process.exitCode = 1;
} else if (cmd === 'list') {
  console.log(`profiles: ${listed.profiles.map((p) => p.name).join(', ')}`);
  console.table(listed.invites.map((i) => ({ status: i.status, profile: listed.profiles.find((p) => p.id === i.profileId)?.name ?? null, link: !!i.url })));
} else if (cmd === 'people') {
  const { status, error, people, switchedOff } = await call('/admin/people');
  if (status !== 200) {
    console.log('FAIL people', status, error);
    process.exitCode = 1;
  } else {
    console.log(`off for everyone: ${switchedOff.join(', ') || 'nothing'}`);
    console.table(people.map((p) => ({ id: p.id, tier: p.tier, status: p.status, features: p.features.join(' '), aiWeek: p.aiWeek, waiting: p.waiting, editable: p.editable })));
  }
} else if (cmd === 'try-edit') {
  const read = async () => (await call('/admin/people')).people?.find((p) => p.id === target);
  const was = await read();
  if (!was?.editable) throw new Error('not an account this can edit');
  const stored = { profileId: was.profileId, status: was.status, on: was.on, off: was.off };
  try {
    const res = await call(`/admin/people/${target}`, { ...stored, status: 'suspended', on: ['mcp'], off: ['ai.narrate'] });
    const now = await read();
    console.log(res.status === 200 && now.status === 'suspended' && !now.features.length && now.on[0] === 'mcp' ? 'OK   paused, nothing on' : `FAIL pause ${res.status}`);
    await call(`/admin/people/${target}`, { ...stored, status: 'active', on: ['mcp'], off: ['ai.narrate'] });
    const back = await read();
    console.log(back.features.includes('mcp') && !back.features.includes('ai.narrate') ? 'OK   single switches apply' : 'FAIL switches');
  } finally {
    await call(`/admin/people/${target}`, stored);
  }
  console.log(JSON.stringify(await read()) === JSON.stringify(was) ? 'OK   put back as it was' : 'FAIL not put back');
} else if (cmd === 'messages') {
  const check = (name, ok, detail = '') => {
    console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} ${detail}`);
    if (!ok) process.exitCode = 1;
  };
  const inList = async () => (await call('/admin/messages')).threads?.find((t) => t.id === target);
  const one = await inList();
  check('is listed, with its last message', one?.status === 'open' && !!one.last);
  check('opens', (await call(`/admin/messages/${target}`)).messages?.length > 0);
  await call(`/admin/messages/${target}/closed`, { closed: true });
  check('closes', (await inList())?.status === 'closed');
  await call(`/admin/messages/${target}/closed`, { closed: false });
  check('opens again', (await inList())?.status === 'open');
  const reply = { id: crypto.randomUUID(), body: 'A reply from the check' };
  check('refuses an empty reply', (await call(`/admin/messages/${target}`, { ...reply, body: ' ' })).status === 400);
  check('refuses a thread that does not exist', (await call(`/admin/messages/${crypto.randomUUID()}`, reply)).status === 404);
  check('replies, and a retry is harmless', (await call(`/admin/messages/${target}`, reply)).status === 200 && (await call(`/admin/messages/${target}`, reply)).status === 200);
  const after = await call(`/admin/messages/${target}`);
  check('shows the reply once, answered', after.thread?.status === 'answered' && after.messages.filter((m) => m.from_team).length === 1);
} else if (cmd === 'coach') {
  const v = await call(`/coach/${target}`);
  const t = v.training;
  const list = await call('/coach');
  console.log(list.status, list.error ?? `${list.people.length} coached or asked`);
  console.log(v.status, v.error ?? (t ? `training: ${t.week} this week, ${t.workouts.length} listed, ${t.stalled.length} stalled, plan ${!!t.plan}` : 'training not shared'));
  if (v.status === 200) console.log(v.friction ? `stuck: ${v.friction.searches.length} searches, ${v.friction.discarded} discarded` : 'stuck points not shared');
} else if (cmd === 'self-test') {
  const check = (name, ok, detail = '') => {
    console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} ${detail}`);
    if (!ok) process.exitCode = 1;
  };
  // Clerk never emails `+clerk_test` addresses.
  const invite = { email: 'invite-check+clerk_test@example.com', profile_id: listed.profiles[0].id };
  check('refuses a bad email', (await call('/admin/invites', { ...invite, email: 'nope' })).error === 'invalid');
  check('refuses an unknown profile', (await call('/admin/invites', { ...invite, profile_id: '00000000-0000-4000-8000-000000000000' })).error === 'invalid');
  const made = await call('/admin/invites', invite);
  check('creates an invite', made.status === 200 && made.invite?.profileId === invite.profile_id, made.error ?? `link: ${!!made.invite?.url}`);
  if (made.invite) {
    const listedInvite = async () => (await call('/admin/invites')).invites?.find((i) => i.id === made.invite.id);
    const waiting = await listedInvite();
    check('is listed as waiting, with its link', waiting?.status === 'pending' && !!waiting.url);
    const again = await call('/admin/invites', invite);
    check('says when one is already waiting', again.error === 'already_invited', String(again.error));
    if (again.invite) await call(`/admin/invites/${again.invite.id}/revoke`, {});
    if (made.invite.url) {
      const hop = await fetch(made.invite.url, { redirect: 'manual' });
      const to = hop.headers.get('location');
      const u = to ? new URL(to) : null;
      check('link lands on the join page with a ticket', u?.pathname === '/join' && u.searchParams.has('__clerk_ticket'), `${hop.status} ${u ? u.host + u.pathname : ''}`);
    }
    check('cancels it', (await call(`/admin/invites/${made.invite.id}/revoke`, {})).status === 200);
    // Clerk leaves cancelled invites out of its list.
    check('is gone from the list', !(await listedInvite()));
  }

  const before = await call('/admin/people');
  const owner = before.people?.find((p) => p.tier === 'owner');
  check('lists people', !!owner, before.error ?? `${before.people?.length} accounts`);
  if (owner) {
    const edit = { profileId: null, status: 'suspended', on: [], off: [] };
    check('refuses to change the owner', (await call(`/admin/people/${owner.id}`, edit)).status === 403);
    check('refuses a half edit', (await call('/admin/people/user_nobody', { status: 'active' })).status === 400);
    check('refuses an account that does not exist', (await call('/admin/people/user_nobody', edit)).status === 404);
    check('refuses an unknown switch', (await call('/admin/switches', { key: 'social.feed', off: true })).status === 400);
    const key = 'ai.narrate';
    if (before.switchedOff.includes(key)) console.log('SKIP switch: it is already off for everyone');
    else {
      const has = async () => (await call('/admin/people')).people?.find((p) => p.id === owner.id)?.features.includes(key);
      try {
        const off = await call('/admin/switches', { key, off: true });
        check('switches a feature off for everyone', off.status === 200 && (await has()) === false);
      } finally {
        const on = await call('/admin/switches', { key, off: false });
        check('and back on', on.status === 200 && (await has()) === true);
      }
    }
  }
}
