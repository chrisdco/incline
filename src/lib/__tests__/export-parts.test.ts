import { describe, expect, it } from 'vitest';

import { countFriends, readAllRows, readFriends, readPhotos } from '@/contracts/export/parts';
import { readEverything, setsCsv } from '../../../web/src/lib/export-data';

/** A server like PostgREST: at most `cap` rows per request, and no word about the rest. */
function server(tables: Record<string, Record<string, unknown>[]>, cap: number, broken?: string) {
  const from = (table: string) => {
    let rows = [...(tables[table] ?? [])];
    const query = {
      select: () => query,
      eq: (k: string, v: unknown) => { rows = rows.filter((r) => r[k] === v); return query; },
      is: (k: string) => { rows = rows.filter((r) => r[k] == null); return query; },
      gt: (k: string, v: string) => { rows = rows.filter((r) => String(r[k]) > v); return query; },
      order: () => query,
      limit: () => query,
      maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      then: (done: (v: unknown) => void) => {
        const out = [...rows].sort((a, b) => String(a.id).localeCompare(String(b.id))).slice(0, cap);
        done(table === broken ? { data: null, error: { message: 'x' } } : { data: out, error: null });
      },
    };
    return query;
  };
  const rpc = async (fn: string, args?: { p_kind: string }) => ({
    data: fn === 'comments_export' ? { written: [], received: [{ text: 'Nice', at: 'x', from: 'someone', workout: 'Push' }] } : args?.p_kind === 'blocked' ? [{ handle: 'someone', name: 'Someone', account: 'public', mine: 'none', theirs: 'none', blocked: true }] : [],
    error: null,
  });
  return { from, rpc } as never;
}

const id = (n: number) => String(n).padStart(4, '0');

describe('a download of your own data', () => {
  it('reads every row from a server that hands out only a few at a time', async () => {
    const stored = Array.from({ length: 23 }, (_, i) => ({ id: id(i) }));
    expect(await readAllRows(async (last) => stored.filter((r) => last == null || r.id > last).slice(0, 5))).toEqual(stored);
  });

  it('keeps a username and a name for each Friends list, nothing else', async () => {
    const friends = await readFriends(async (kind) => (kind === 'following'
      ? [{ handle: 'sam_lifts', name: 'Sam', account: 'private', mine: 'active', theirs: 'none', blocked: false }]
      : []), async () => ({ written: [{ text: 'Nice', at: 'x' }], received: [] }));
    expect(friends.commentsWritten).toEqual([{ text: 'Nice', at: 'x' }]);
    expect(friends.following).toEqual([{ username: 'sam_lifts', name: 'Sam' }]);
    expect(countFriends(friends)).toBe(2);
  });

  const tables = {
    workout_logs: [
      { id: id(1), user_id: 'me', name: 'Push, A', started_at: '2026-12-01T10:00:00Z', ended_at: '2026-12-01T11:00:00Z' },
      { id: id(2), user_id: 'me', name: 'Still open', started_at: '2026-12-02T10:00:00Z', ended_at: null },
      { id: id(3), user_id: 'other', name: 'Not mine', started_at: '2026-12-02T10:00:00Z', ended_at: '2026-12-02T11:00:00Z' },
    ],
    set_entries: Array.from({ length: 37 }, (_, i) => ({
      id: id(i), user_id: 'me', workout_log_id: id(i === 0 ? 2 : 1), ref_type: 'catalog', catalog_external_id: 'bench', set_index: i, weight: 60, reps: 8, completed: true, set_type: 'working',
    })),
    user_templates: [{ id: id(1), user_id: 'me', name: 'Push' }, { id: id(2), user_id: 'me', name: 'Old', deleted_at: 'x' }],
  };

  it('the web download has every set, routines and Friends, and only finished workouts of mine', async () => {
    const all = await readEverything(server(tables, 10), 'me');
    expect(all.workouts.map((w) => w.name)).toEqual(['Push, A']);
    expect(all.sets).toHaveLength(36);
    expect(all.routines.map((r) => r.name)).toEqual(['Push']);
    expect(all.friends.blocked).toEqual([{ username: 'someone', name: 'Someone' }]);
    expect(all.friends.commentsReceived).toHaveLength(1);
    const csv = setsCsv(all).split('\n');
    expect(csv).toHaveLength(37);
    expect(csv[1]).toContain('"Push, A",2026-12-01,bench,60,8,true,working');
  });

  it('my photo comes along as a link; none, no question asked', async () => {
    const id = '3f2b8c1e-0000-4000-8000-000000000001';
    const sign = async (paths: string[]) => paths.map((p) => `https://x/${p}`);
    expect(await readPhotos({ avatar: null, banner: id }, sign)).toEqual([{ kind: 'banner', link: `https://x/${id}.jpg` }]);
    expect(await readPhotos({ avatar: null, banner: null }, async () => Promise.reject(new Error('asked')))).toEqual([]);
  });

  it('one part that fails stops the download instead of leaving a gap', async () => {
    await expect(readEverything(server(tables, 10, 'user_programs'), 'me')).rejects.toThrow("Couldn't read everything");
  });
});
