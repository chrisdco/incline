/**
 * What an edit says it changed, and how a pulled row meets one that is still
 * waiting. The simulator (sync-sim.test.ts) covers the whole trip; these are
 * the parts it can't reach: queues and rows from before the update.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDbHandle } from '@/db/__tests__/sqlite-adapter';

let currentDb: TestDbHandle | null = null;
vi.mock('@/db/client', () => ({ openDatabase: async () => currentDb, openWriterDatabase: async () => currentDb }));

import { SCHEMA_STATEMENTS } from '@/db/schema';
import { migration034 } from '@/db/migrations/034_sync_merge';
import { buildPushOp } from '../mappers';
import { mergeOp, mergePulled, readBases, readPending, saveBases } from '../merge';
import { enqueueSync, listOutbox } from '../outbox';

const GYM = 'aaaaaaaa-0000-4000-8000-000000000001';
const at = (n: number) => new Date(n).toISOString();
const edit = (more: Record<string, unknown>, updated: number) =>
  enqueueSync('gyms', GYM, 'upsert', { name: 'Home', unit: 'metric', bar_weight: 20, plates: [20, 10], sort_order: 0, created_at: 1, deleted_at: null, updated_at: updated, ...more });
const cloud = (more: Record<string, unknown> = {}) => ({
  id: GYM, user_id: 'u', name: 'Home', unit: 'metric', bar_weight: 20, plates: [20, 10], sort_order: 0,
  created_at: '1970-01-01T00:00:00.001+00:00', updated_at: '1970-01-01T00:00:05+00:00', deleted_at: null, ...more,
});

let close: () => void;
const mount = (t: ReturnType<typeof createTestDatabase>) => { currentDb = t.db; close = t.close; };
beforeEach(() => mount(createTestDatabase()));
afterEach(() => close());

describe('what an edit says it changed', () => {
  it('only the changed column, timed after what the phone had seen even on a slow clock', async () => {
    await saveBases('gyms', [[GYM, cloud()]]);
    await edit({ name: 'New' }, 100); // the row is from 5000: this clock is behind
    const [item] = await listOutbox();
    expect(item.fields).toEqual({ name: 5001 });
  });

  it('columns that belong together go together', async () => {
    await saveBases('gyms', [[GYM, cloud()]]);
    await edit({ bar_weight: 15 }, 6000);
    expect((await listOutbox())[0].fields).toEqual({ unit: 6000, bar_weight: 6000, plates: 6000 });
  });

  it('a second edit keeps the first one\'s time', async () => {
    await saveBases('gyms', [[GYM, cloud()]]);
    await edit({ name: 'New' }, 6000);
    await edit({ name: 'New', sort_order: 3 }, 9000);
    expect((await listOutbox())[0].fields).toEqual({ name: 6000, sort_order: 9000 });
  });

  it('saving without a change queues nothing', async () => {
    await saveBases('gyms', [[GYM, cloud()]]);
    await edit({}, 6000);
    expect(await listOutbox()).toEqual([]);
  });

  it('a row the server never sent counts as changed as a whole', async () => {
    await edit({}, 6000);
    expect(Object.keys((await listOutbox())[0].fields!)).toEqual(expect.arrayContaining(['name', 'plates', 'created_at', 'deleted_at']));
  });

  it('unchanged columns go up as the server gave them, for a server that writes whole rows', async () => {
    await saveBases('gyms', [[GYM, cloud()]]);
    await edit({ name: 'New' }, 6000);
    await saveBases('gyms', [[GYM, cloud({ bar_weight: 15, updated_at: at(8000) })]]);
    const [item] = await listOutbox();
    const op = mergeOp(buildPushOp('gyms', item, 'u'), item.fields, (await readBases('gyms', [GYM])).get(GYM)!);
    expect(op.row).toMatchObject({ name: 'New', bar_weight: 15, updated_at: at(8001) });
    expect(op.changed).toEqual({ name: at(6000) });
  });
});

describe('a queue from before the update', () => {
  const old = async (updated: number) => {
    await currentDb!.runAsync(
      "INSERT INTO sync_outbox (table_name, row_uuid, op, payload, created_at) VALUES ('gyms', ?, 'upsert', ?, 1)",
      GYM, JSON.stringify({ name: 'Old queue', updated_at: updated }),
    );
    return (await readPending('gyms', [GYM])).get(GYM)!;
  };

  it('uploads as a whole row, without `changed`', async () => {
    await old(6000);
    const [item] = await listOutbox();
    expect(mergeOp(buildPushOp('gyms', item, 'u'), item.fields, null).changed).toBeUndefined();
  });

  it('newer than the pulled row: the local row stays; older: the server wins', async () => {
    const pending = await old(6000);
    expect(mergePulled('gyms', cloud(), pending, null)).toBeNull();
    expect(mergePulled('gyms', cloud({ updated_at: at(7000) }), pending, null)?.keep).toEqual({});
  });

  it('the migration keeps the queue and reads every table once more', async () => {
    close();
    mount(createTestDatabase({ ddl: SCHEMA_STATEMENTS.filter((s) => !s.includes('sync_base')).map((s) => s.replace(/,\s*fields TEXT/, '')) }));
    await old(6000).catch(() => {});
    await currentDb!.runAsync("INSERT INTO schema_meta (key, value) VALUES ('sync_cursor:gyms', '{}'), ('owner_user_id', 'u')");
    await migration034.up(currentDb as never);
    await migration034.up(currentDb as never);
    expect((await listOutbox())[0]).toMatchObject({ rowUuid: GYM, fields: null });
    expect(await currentDb!.getAllAsync('SELECT key FROM schema_meta')).toEqual([{ key: 'owner_user_id' }]);
    await edit({ name: 'New' }, 9000);
    expect((await listOutbox())[0].fields).toMatchObject({ name: 9000 });
  });
});
