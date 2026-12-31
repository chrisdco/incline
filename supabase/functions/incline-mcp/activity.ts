import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

import { changedSince, planRestore, type ActivityItem, type ActivityTarget, type UndoError } from '../_shared/contracts/mcp/activity.ts';

/**
 * MCP write log + undo (supabase/mcp-activity.sql, contracts/mcp/activity.ts).
 * A recorded write stores what it replaced; undo writes it back through the
 * same synced tables (fresh updated_at, so every device pulls the result),
 * and refuses when anything in the target changed after the AI's write.
 */

interface TargetTables {
  parent: string;
  /** Rows of their own under the parent; a meal keeps its foods inside. */
  child?: { table: string; fk: string };
  fields: string[];
}

const TABLES: Record<ActivityTarget, TargetTables> = {
  routine: { parent: 'user_templates', child: { table: 'user_template_exercises', fk: 'template_id' }, fields: ['name', 'description', 'estimated_minutes'] },
  program: { parent: 'user_programs', child: { table: 'user_program_workouts', fk: 'program_id' }, fields: ['name', 'description', 'weeks'] },
  meal: { parent: 'meal_logs', fields: ['meal_type', 'eaten_at', 'items'] },
};

type Row = Record<string, unknown> & { id: string };
const NO_ROWS = { data: [], error: null };

export interface Snapshot {
  parent: Record<string, unknown>;
  rows: Row[];
}

/** The target as it is right now: parent fields + live child rows, every column. */
export async function takeSnapshot(db: SupabaseClient, userId: string, kind: ActivityTarget, id: string): Promise<Snapshot | null> {
  const t = TABLES[kind];
  const [p, c] = await Promise.all([
    db.from(t.parent).select(t.fields.join(', ')).eq('user_id', userId).eq('id', id).is('deleted_at', null).maybeSingle(),
    t.child ? db.from(t.child.table).select('*').eq('user_id', userId).eq(t.child.fk, id).is('deleted_at', null) : NO_ROWS,
  ]);
  if (p.error || c.error || !p.data) return null;
  return { parent: p.data as unknown as Record<string, unknown>, rows: (c.data ?? []) as Row[] };
}

export interface RecordInput {
  userId: string;
  tokenId: string | null;
  client: string;
  tool: string;
  kind: ActivityTarget;
  targetId: string;
  targetName: string;
  changes: string[];
  snapshot: Snapshot | null;
  appliedAt: string;
}

/** Changes stay listed (and undoable) this long in Connected AI. */
export const ACTIVITY_KEEP_DAYS = 90;

/** Best effort: a failed log line never fails the write the user agreed to. */
export async function recordActivity(db: SupabaseClient, a: RecordInput): Promise<void> {
  const { error } = await db.from('mcp_activity').insert({
    user_id: a.userId,
    token_id: a.tokenId,
    client: a.client.slice(0, 60) || 'AI app',
    tool: a.tool,
    target_kind: a.kind,
    target_id: a.targetId,
    target_name: a.targetName.slice(0, 120),
    changes: a.changes.slice(0, 40),
    snapshot: a.snapshot,
    applied_at: a.appliedAt,
  });
  if (error) console.error('activity record failed', error.message);
  // Keep ACTIVITY_KEEP_DAYS: prune this person's older rows on each write (cheap: indexed by user and date).
  const cutoff = new Date(Date.now() - ACTIVITY_KEEP_DAYS * 86_400_000).toISOString();
  const { error: pruneError } = await db.from('mcp_activity').delete().eq('user_id', a.userId).lt('created_at', cutoff);
  if (pruneError) console.error('activity prune failed', pruneError.message);
}

export async function listActivity(db: SupabaseClient, userId: string, limit = 50): Promise<ActivityItem[]> {
  const { data } = await db
    .from('mcp_activity')
    .select('id, client, tool, target_kind, target_id, target_name, changes, created_at, undone_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);
  return (data ?? []) as ActivityItem[];
}

export async function undoActivity(db: SupabaseClient, userId: string, id: string): Promise<{ ok: true } | { ok: false; error: UndoError }> {
  const { data: act } = await db
    .from('mcp_activity')
    .select('id, tool, target_kind, target_id, snapshot, applied_at, undone_at')
    .eq('user_id', userId)
    .eq('id', id)
    .maybeSingle();
  if (!act) return { ok: false, error: 'gone' };
  if (act.undone_at) return { ok: false, error: 'already' };
  const kind = act.target_kind as ActivityTarget;
  const t = TABLES[kind];
  const [p, c] = await Promise.all([
    db.from(t.parent).select('id, updated_at, deleted_at').eq('user_id', userId).eq('id', act.target_id).maybeSingle(),
    // Deleted rows too: a row removed after the AI's write is a later change.
    t.child ? db.from(t.child.table).select('id, updated_at, deleted_at').eq('user_id', userId).eq(t.child.fk, act.target_id) : NO_ROWS,
  ]);
  if (p.error || c.error) return { ok: false, error: 'failed' };
  if (!p.data) return { ok: false, error: 'gone' };
  const rows = (c.data ?? []) as { id: string; updated_at: string | null; deleted_at: string | null }[];
  const later = changedSince(act.applied_at, [p.data.updated_at, ...rows.map((r) => r.updated_at)]);
  const snap = act.snapshot as Snapshot | null;
  // Deleted by this very write (edit_meal's remove): that is what undo brings back. Any other delete is
  // someone's own, even one made earlier on a phone that was offline, and stays.
  const byThis = snap != null && !later && Date.parse(p.data.deleted_at ?? '') === Date.parse(act.applied_at);
  if (p.data.deleted_at && !byThis) return { ok: false, error: 'gone' };
  if (later) return { ok: false, error: 'changed_since' };

  const now = new Date().toISOString();
  const live = rows.filter((r) => !r.deleted_at).map((r) => r.id);

  if (!snap) {
    // Undo a create: remove what the AI added.
    if (t.child && live.length) {
      const { error } = await db.from(t.child.table).update({ deleted_at: now, updated_at: now }).eq('user_id', userId).in('id', live);
      if (error) return { ok: false, error: 'failed' };
    }
    const { error } = await db.from(t.parent).update({ deleted_at: now, updated_at: now }).eq('user_id', userId).eq('id', act.target_id);
    if (error) return { ok: false, error: 'failed' };
  } else {
    const { restore, removeIds } = planRestore(snap.rows, live);
    const parent: Record<string, unknown> = { updated_at: now, deleted_at: null };
    for (const f of t.fields) if (f in snap.parent) parent[f] = snap.parent[f];
    const { error: pe } = await db.from(t.parent).update(parent).eq('user_id', userId).eq('id', act.target_id);
    if (pe) return { ok: false, error: 'failed' };
    if (t.child && restore.length) {
      const { fk } = t.child;
      const { error } = await db.from(t.child.table).upsert(restore.map((r) => ({ ...r, user_id: userId, [fk]: act.target_id, deleted_at: null, updated_at: now })));
      if (error) return { ok: false, error: 'failed' };
    }
    if (t.child && removeIds.length) {
      const { error } = await db.from(t.child.table).update({ deleted_at: now, updated_at: now }).eq('user_id', userId).in('id', removeIds);
      if (error) return { ok: false, error: 'failed' };
    }
  }
  await db.from('mcp_activity').update({ undone_at: now }).eq('id', id).eq('user_id', userId);
  return { ok: true };
}
