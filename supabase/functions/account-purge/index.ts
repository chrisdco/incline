import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

/**
 * Grace-period account purge (docs/decisions/ACCOUNT-DELETION.md). Called by
 * pg_cron every night (supabase/account-purge.sql), never by users:
 * the bearer must match the Vault secret `account_purge_secret`.
 *
 * For each account past `purge_at`: photos (Storage), every row with its
 * user_id (purge_user_rows, all tables), the Clerk user, then the
 * account_deletions row last, so a failure is retried on the next run.
 *
 * Ships dark: refuses unless the ACCOUNT_DELETION_ENABLED secret is "true".
 * Needs CLERK_SECRET_KEY as a function secret.
 */

const BUCKET = 'workout-photos';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

type StorageEntry = { name: string; id?: string | null; metadata?: Record<string, unknown> | null };

/** Photos live at <userId>/<logUuid>/<photoUuid>.jpg; depth-capped, paginated to empty. */
async function removePrefix(db: SupabaseClient, prefix: string, depth = 0): Promise<void> {
  if (depth > 3) return;
  for (let i = 0; i < 100; i++) {
    const { data, error } = await db.storage.from(BUCKET).list(prefix, { limit: 100 });
    if (error) throw new Error(`storage list: ${error.message}`);
    if (!data || data.length === 0) return;
    const files: string[] = [];
    const dirs: string[] = [];
    for (const e of data as StorageEntry[]) {
      if (e.id != null || e.metadata != null) files.push(`${prefix}${e.name}`);
      else dirs.push(`${prefix}${e.name}/`);
    }
    if (files.length > 0) {
      const { error: delError } = await db.storage.from(BUCKET).remove(files);
      if (delError) throw new Error(`storage remove: ${delError.message}`);
    }
    for (const dir of dirs) await removePrefix(db, dir, depth + 1);
    if (data.length < 100 && dirs.length === 0) return;
  }
  throw new Error('storage delete did not converge');
}

/** Photo and banner: named at random, so the database says which are theirs (supabase/social-media.sql). */
async function removeProfileMedia(db: SupabaseClient, userId: string): Promise<void> {
  const { data, error } = await db.rpc('media_files', { p_user: userId });
  if (error) throw new Error(`profile media: ${error.message}`);
  const files = (data ?? []) as string[];
  if (!files.length) return;
  const { error: delError } = await db.storage.from('profile-media').remove(files);
  if (delError) throw new Error(`profile media remove: ${delError.message}`);
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { ok: false, error: 'method_not_allowed' });

  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return json(500, { ok: false, error: 'server_misconfigured' });
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const bearer = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  if (bearer.length < 32) return json(401, { ok: false, error: 'unauthorized' });
  const { data: ok, error: authError } = await db.rpc('account_purge_secret_ok', { p_secret: bearer });
  if (authError || ok !== true) return json(401, { ok: false, error: 'unauthorized' });

  if (Deno.env.get('ACCOUNT_DELETION_ENABLED') !== 'true') return json(503, { ok: false, error: 'disabled' });
  const clerkSecret = Deno.env.get('CLERK_SECRET_KEY');
  if (!clerkSecret) return json(500, { ok: false, error: 'clerk_secret_missing' });

  const { data: due, error } = await db
    .from('account_deletions')
    .select('user_id')
    .lte('purge_at', new Date().toISOString());
  if (error) return json(500, { ok: false, error: error.message });

  const results: { ok: boolean; rows?: number; error?: string }[] = [];
  for (const { user_id: userId } of (due ?? []) as { user_id: string }[]) {
    try {
      await removePrefix(db, `${userId}/`);
      await removeProfileMedia(db, userId);
      const { data: rows, error: rowsError } = await db.rpc('purge_user_rows', { p_user: userId });
      if (rowsError) throw new Error(`rows: ${rowsError.message}`);
      const clerk = await fetch(`https://api.clerk.com/v1/users/${encodeURIComponent(userId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${clerkSecret}` },
        signal: AbortSignal.timeout(15_000),
      });
      // 404: already deleted in the Clerk dashboard, still a success.
      if (!clerk.ok && clerk.status !== 404) throw new Error(`clerk: ${clerk.status}`);
      const { error: flagError } = await db.from('account_deletions').delete().eq('user_id', userId);
      if (flagError) throw new Error(`account_deletions: ${flagError.message}`);
      results.push({ ok: true, rows: Number(rows) || 0 });
    } catch (e) {
      // No user ids in the response or logs beyond the count.
      results.push({ ok: false, error: e instanceof Error ? e.message : 'unknown' });
    }
  }
  const failed = results.filter((r) => !r.ok);
  if (failed.length) {
    console.error('[account-purge] failures', failed);
    // Someone was promised a date: the owner hears about it. Tried again the next night.
    await db.rpc('inbox_notify_admins', {
      p_kind: 'account_purge',
      p_title: 'Deleting an account failed',
      p_body: `${failed.length} of ${results.length} could not be deleted. It is tried again tomorrow night.`,
    });
  }
  return json(failed.length ? 500 : 200, { ok: failed.length === 0, due: results.length, purged: results.length - failed.length, failed: failed.length });
});
