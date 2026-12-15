#!/usr/bin/env node
/**
 * Invitations from a terminal (docs/decisions/PEOPLE.md), for checks; the
 * owner normally uses /admin/people on the web.
 *
 *   node scripts/people-check.mjs list
 *   node scripts/people-check.mjs self-test   invite a Clerk test address (no email is sent), then cancel it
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

const [cmd = 'list'] = process.argv.slice(2);
const listed = await call('/admin/invites');
if (listed.status !== 200) {
  console.log('FAIL list', listed.status, listed.error);
  process.exitCode = 1;
} else if (cmd === 'list') {
  console.log(`profiles: ${listed.profiles.map((p) => p.name).join(', ')}`);
  console.table(listed.invites.map((i) => ({ status: i.status, profile: listed.profiles.find((p) => p.id === i.profileId)?.name ?? null, link: !!i.url })));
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
}
