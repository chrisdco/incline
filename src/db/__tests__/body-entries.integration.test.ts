/**
 * Measurements delete + Undo: real queries against the real schema. A
 * restored entry is listed again and its outbox row is an upsert, so the
 * server gets it back too.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDbHandle } from './sqlite-adapter';

vi.mock('expo-crypto', () => {
  let n = 0;
  return { randomUUID: () => `body-uuid-${++n}`, CryptoDigestAlgorithm: { SHA256: 'SHA256' }, digestStringAsync: async () => 'x' };
});

let currentDb: TestDbHandle | null = null;
vi.mock('../client', () => ({
  openDatabase: async () => currentDb!,
  openWriterDatabase: async () => currentDb!,
  isDatabaseReady: () => currentDb != null,
  __resetDatabaseCacheForTests: () => {},
}));

import {
  addBodyweightEntry,
  deleteBodyweightEntry,
  getBodyweightEntries,
  restoreBodyweightEntry,
} from '../queries/bodyweight';
import {
  addBodyMeasurement,
  deleteBodyMeasurement,
  getBodyMeasurements,
  restoreBodyMeasurement,
} from '../queries/measurements';

let closeDb = () => {};
beforeEach(() => {
  closeDb();
  const t = createTestDatabase({ failOn: null });
  currentDb = t.db;
  closeDb = t.close;
});
afterEach(() => {
  closeDb();
  currentDb = null;
});

const outboxOp = async (table: string) =>
  (await currentDb!.getFirstAsync<{ op: string; payload: string }>('SELECT op, payload FROM sync_outbox WHERE table_name = ?', table));

describe('body entries delete + undo', () => {
  it('restores a bodyweight entry and re-syncs it as an upsert', async () => {
    await addBodyweightEntry(70.5, 'kg');
    const [entry] = await getBodyweightEntries();
    await deleteBodyweightEntry(entry.id);
    expect(await getBodyweightEntries()).toHaveLength(0);
    expect((await outboxOp('bodyweight_entries'))?.op).toBe('delete');

    await restoreBodyweightEntry(entry.id);
    const back = await getBodyweightEntries();
    expect(back).toHaveLength(1);
    expect(back[0].weight).toBeCloseTo(70.5);
    const ob = await outboxOp('bodyweight_entries');
    expect(ob?.op).toBe('upsert');
    expect(JSON.parse(ob!.payload)).toMatchObject({ weight: 70.5, deleted_at: null });
  });

  it('restores a tape measurement', async () => {
    await addBodyMeasurement('waist', 84, 'cm');
    const [m] = await getBodyMeasurements('waist');
    await deleteBodyMeasurement(m.id);
    expect(await getBodyMeasurements('waist')).toHaveLength(0);
    await restoreBodyMeasurement(m.id);
    expect(await getBodyMeasurements('waist')).toHaveLength(1);
    expect((await outboxOp('body_measurements'))?.op).toBe('upsert');
  });
});
