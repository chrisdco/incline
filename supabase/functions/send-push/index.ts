import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

import {
  EXPO_RECEIPT_CHUNK,
  EXPO_SEND_CHUNK,
  inboxPushMessage,
  pushErrorAction,
  pushWanted,
  type ExpoPushMessage,
} from '../_shared/contracts/inbox/push.ts';

/**
 * Sends inbox items as Expo pushes (docs/decisions/INBOX.md "Push";
 * supabase/push.sql). Never called by people: the bearer must match the
 * Vault secret `push_secret`, which only the database holds. The database
 * pokes this function when new inbox items land (statement trigger) and every
 * 5 min while retries or receipts are due (pg_cron).
 *
 * One run: claim due outbox rows → read every person's devices in one query →
 * send in chunks of 100 → keep ticket ids for receipts, forget tokens Expo
 * says are gone. A failed request is retried with backoff; a per-device error
 * is noted on the token. Then read receipts older than 15 min.
 *
 * Optional secret EXPO_ACCESS_TOKEN: needed only if "enhanced push security"
 * is on for the Expo project.
 */

const EXPO_SEND = 'https://exp.host/--/api/v2/push/send';
const EXPO_RECEIPTS = 'https://exp.host/--/api/v2/push/getReceipts';
const CLAIM = 50;
const MAX_ROUNDS = 6;

type Db = SupabaseClient;
type Claimed = {
  item_id: string;
  user_id: string;
  kind: string;
  title: string;
  body: string;
  link: string | null;
  data: Record<string, unknown> | null;
  attempts: number;
};
type Device = { token: string; user_id: string; muted_kinds: string[] | null };
type Ticket = { status: 'ok'; id: string } | { status: 'error'; message?: string; details?: { error?: string } };
type Receipt = { status: 'ok' } | { status: 'error'; message?: string; details?: { error?: string } };

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function chunks<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

function expoHeaders(): HeadersInit {
  const token = Deno.env.get('EXPO_ACCESS_TOKEN')?.trim();
  return {
    Accept: 'application/json',
    'Accept-Encoding': 'gzip, deflate',
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function postExpo<T>(url: string, body: unknown): Promise<T | null> {
  try {
    const res = await fetch(url, { method: 'POST', headers: expoHeaders(), body: JSON.stringify(body) });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

type Outcome = { drop: Set<string>; notes: Map<string, string>; receipts: { ticket_id: string; token: string }[] };

function readTickets(messages: ExpoPushMessage[], tickets: Ticket[], out: Outcome): void {
  messages.forEach((m, i) => {
    const t = tickets[i];
    if (!t) return;
    if (t.status === 'ok') out.receipts.push({ ticket_id: t.id, token: m.to });
    else if (pushErrorAction(t.details?.error) === 'drop_token') out.drop.add(m.to);
    else out.notes.set(m.to, (t.details?.error ?? t.message ?? 'error').slice(0, 200));
  });
}

async function applyOutcome(db: Db, out: Outcome): Promise<void> {
  if (out.drop.size) await db.from('push_tokens').delete().in('token', [...out.drop]);
  // One update per distinct error, not per device.
  const byError = new Map<string, string[]>();
  for (const [token, error] of out.notes) {
    if (!out.drop.has(token)) byError.set(error, [...(byError.get(error) ?? []), token]);
  }
  for (const [error, tokens] of byError) await db.from('push_tokens').update({ last_error: error }).in('token', tokens);
  const keep = out.receipts.filter((r) => !out.drop.has(r.token));
  if (keep.length) await db.from('push_receipts').upsert(keep, { onConflict: 'ticket_id', ignoreDuplicates: true });
}

/** One claim of up to CLAIM items. Returns how many items were claimed. */
async function sendRound(db: Db, stats: { sent: number; retried: number; skipped: number }): Promise<number> {
  const { data, error } = await db.rpc('push_claim', { p_limit: CLAIM });
  if (error) throw new Error(`claim: ${error.message}`);
  const items = (data ?? []) as Claimed[];
  if (!items.length) return 0;

  // Every person's devices in one read (never per item).
  const users = [...new Set(items.map((i) => i.user_id))];
  const { data: devs, error: devError } = await db
    .from('push_tokens')
    .select('token, user_id, muted_kinds')
    .in('user_id', users);
  if (devError) {
    await db.rpc('push_retry', { p_items: items.map((i) => i.item_id) });
    throw new Error(`devices: ${devError.message}`);
  }
  const byUser = new Map<string, Device[]>();
  for (const d of (devs ?? []) as Device[]) byUser.set(d.user_id, [...(byUser.get(d.user_id) ?? []), d]);

  const messages: { item: string; message: ExpoPushMessage }[] = [];
  for (const item of items) {
    for (const d of byUser.get(item.user_id) ?? []) {
      if (pushWanted(item.kind, d.muted_kinds)) messages.push({ item: item.item_id, message: inboxPushMessage({ id: item.item_id, title: item.title, body: item.body, link: item.link, data: item.data }, d.token) });
    }
  }

  const out: Outcome = { drop: new Set(), notes: new Map(), receipts: [] };
  const failedItems = new Set<string>();
  for (const batch of chunks(messages, EXPO_SEND_CHUNK)) {
    const res = await postExpo<{ data?: Ticket[] }>(EXPO_SEND, batch.map((b) => b.message));
    if (!res?.data || !Array.isArray(res.data)) {
      for (const b of batch) failedItems.add(b.item);
      continue;
    }
    readTickets(batch.map((b) => b.message), res.data, out);
  }
  await applyOutcome(db, out);

  // An item goes again only if none of its messages got through, so a retry
  // never sends twice to the same phone. Partly sent items are done.
  const sentItems = new Set(messages.filter((m) => !failedItems.has(m.item)).map((m) => m.item));
  const retry = [...failedItems].filter((id) => !sentItems.has(id));
  const done = items.map((i) => i.item_id).filter((id) => !retry.includes(id));
  if (retry.length) await db.rpc('push_retry', { p_items: retry });
  if (done.length) await db.from('push_outbox').delete().in('item_id', done);

  stats.sent += out.receipts.length;
  stats.retried += retry.length;
  stats.skipped += items.filter((i) => !messages.some((m) => m.item === i.item_id)).length;
  return items.length;
}

/** Receipts older than 15 min: forget uninstalled devices, then clear the ids. */
async function readReceipts(db: Db): Promise<{ checked: number; dropped: number }> {
  const before = new Date(Date.now() - 15 * 60_000).toISOString();
  const { data, error } = await db
    .from('push_receipts')
    .select('ticket_id, token')
    .lt('created_at', before)
    .limit(EXPO_RECEIPT_CHUNK);
  if (error || !data?.length) return { checked: 0, dropped: 0 };
  const rows = data as { ticket_id: string; token: string }[];
  const res = await postExpo<{ data?: Record<string, Receipt> }>(EXPO_RECEIPTS, { ids: rows.map((r) => r.ticket_id) });
  if (!res?.data) return { checked: 0, dropped: 0 };
  const out: Outcome = { drop: new Set(), notes: new Map(), receipts: [] };
  for (const r of rows) {
    const receipt = res.data[r.ticket_id];
    if (receipt?.status !== 'error') continue;
    if (pushErrorAction(receipt.details?.error) === 'drop_token') out.drop.add(r.token);
    else out.notes.set(r.token, (receipt.details?.error ?? receipt.message ?? 'error').slice(0, 200));
  }
  await applyOutcome(db, out);
  // A receipt Expo no longer has (older than a day) is gone for good, so clear those too.
  await db.from('push_receipts').delete().in('ticket_id', rows.map((r) => r.ticket_id));
  return { checked: rows.length, dropped: out.drop.size };
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { ok: false, error: 'method_not_allowed' });

  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return json(500, { ok: false, error: 'server_misconfigured' });
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const bearer = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  if (bearer.length < 32) return json(401, { ok: false, error: 'unauthorized' });
  const { data: ok, error: authError } = await db.rpc('push_secret_ok', { p_secret: bearer });
  if (authError || ok !== true) return json(401, { ok: false, error: 'unauthorized' });

  const stats = { sent: 0, retried: 0, skipped: 0 };
  try {
    for (let round = 0; round < MAX_ROUNDS; round++) {
      if ((await sendRound(db, stats)) < CLAIM) break;
    }
    const receipts = await readReceipts(db);
    // Counts only: no tokens, ids or text in the logs.
    console.log('[send-push]', JSON.stringify({ ...stats, receipts }));
    return json(200, { ok: true, ...stats, receipts });
  } catch (e) {
    console.error('[send-push] failed', e instanceof Error ? e.message : 'unknown');
    return json(500, { ok: false, error: 'send_failed', ...stats });
  }
});
