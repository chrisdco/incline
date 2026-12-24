/**
 * A finished workout beats a delete that never saw it finished
 * (docs/decisions/SYNC-MERGE.md). One phone finishes offline while another
 * deletes what still looks like an open workout. Before uploading, ask the
 * server which of the two happened, take its rows, and put the workout back
 * with its done sets. A delete made after seeing it finished stands.
 *
 * What to put back is written down first, so an app closed halfway carries on.
 */
import { openDatabase } from '@/db/client';
import { restoreDeletedWorkout } from '@/db/queries/restore-workout';

import { readBases, readPending } from './merge';
import type { RemoteRow } from './pull';
import { getMeta, KEEP_FINISHED_KEY, setMeta } from './state';

/** `here`: finished on this phone. `elsewhere`: deleted on this phone. */
type FinishedWhere = 'here' | 'elsewhere';

export interface KeptWorkout {
  uuid: string;
  finished: FinishedWhere;
}

interface Note extends KeptWorkout {
  /** False while the workout still has to be put back. */
  back: boolean;
}

async function readNotes(): Promise<Note[]> {
  try {
    const parsed: unknown = JSON.parse((await getMeta(KEEP_FINISHED_KEY)) ?? '[]');
    return Array.isArray(parsed) ? (parsed as Note[]) : [];
  } catch {
    return [];
  }
}

const saveNotes = (notes: Note[]) => setMeta(KEEP_FINISHED_KEY, JSON.stringify(notes));

/** Workouts whose finish, or whose delete, this phone has not uploaded yet. */
async function waiting(): Promise<KeptWorkout[]> {
  const db = await openDatabase();
  const logs = await db.getAllAsync<{ uuid: string; ended_at: number | null; deleted_at: number | null }>(
    `SELECT w.uuid, w.ended_at, w.deleted_at FROM sync_outbox o JOIN workout_logs w ON w.uuid = o.row_uuid
     WHERE o.table_name = 'workout_logs' AND (w.ended_at IS NULL) = (w.deleted_at IS NOT NULL)`,
  );
  if (logs.length === 0) return [];
  const ids = logs.map((l) => l.uuid);
  const [bases, pending] = [await readBases('workout_logs', ids), await readPending('workout_logs', ids)];
  return logs
    .filter((l) => {
      // The server already had it finished: an ordinary edit or delete.
      if (bases.get(l.uuid)?.ended_at != null) return false;
      const fields = pending.get(l.uuid)?.fields;
      return fields != null && (l.deleted_at != null ? 'deleted_at' : 'ended_at') in fields;
    })
    .map((l) => ({ uuid: l.uuid, finished: l.deleted_at != null ? 'elsewhere' as const : 'here' as const }));
}

/** Runs before the upload. `pull` brings in the server's rows, the sets included. */
export async function keepFinished(
  fetchLogs: (ids: string[]) => Promise<RemoteRow[]>,
  pull: () => Promise<void>,
  stillOwner: () => Promise<void>,
): Promise<void> {
  let notes = await readNotes();
  const known = new Set(notes.filter((n) => !n.back).map((n) => n.uuid));
  const ask = (await waiting()).filter((w) => !known.has(w.uuid));
  if (ask.length > 0) {
    const server = new Map((await fetchLogs(ask.map((w) => w.uuid))).map((r) => [String(r.id), r]));
    const found = ask.filter(({ uuid, finished }) => {
      const row = server.get(uuid);
      if (!row) return false;
      return finished === 'here'
        ? row.deleted_at != null && row.ended_at == null
        : row.deleted_at == null && row.ended_at != null;
    });
    if (found.length > 0) {
      const again = new Set(found.map((f) => f.uuid));
      notes = [...notes.filter((n) => !again.has(n.uuid)), ...found.map((f) => ({ ...f, back: false }))];
      await stillOwner();
      await saveNotes(notes);
    }
  }
  if (notes.every((n) => n.back)) return;

  await pull();
  for (const note of notes.filter((n) => !n.back)) {
    await stillOwner();
    const restored = await restoreDeletedWorkout(note.uuid);
    // Nothing done in it, or already back: nothing to say.
    notes = restored
      ? notes.map((n) => (n === note ? { ...n, back: true } : n))
      : notes.filter((n) => n !== note);
    await saveNotes(notes);
  }
}

/** Workouts that came back and that the person has not been told about. */
export async function listKeptWorkouts(): Promise<{ logId: number; name: string; finished: FinishedWhere }[]> {
  const back = (await readNotes()).filter((n) => n.back);
  if (back.length === 0) return [];
  const db = await openDatabase();
  const out: { logId: number; name: string; finished: FinishedWhere }[] = [];
  for (const { uuid, finished } of back) {
    const log = await db.getFirstAsync<{ id: number; name: string }>(
      'SELECT id, name FROM workout_logs WHERE uuid = ? AND deleted_at IS NULL', uuid,
    );
    if (log) out.push({ logId: log.id, name: log.name, finished });
  }
  return out;
}

export async function keptWorkoutsTold(): Promise<void> {
  const notes = await readNotes();
  if (notes.some((n) => n.back)) await saveNotes(notes.filter((n) => !n.back));
}
