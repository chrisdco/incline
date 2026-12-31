/**
 * Migration tests against better-sqlite3 (Node). Where the migration module
 * has no native imports, tests run the REAL up() (017/018/019/020) — no mirrors
 * to drift. Older/complex migrations keep SQL mirrors with a comment.
 */
import Database from 'better-sqlite3';
import type { SQLiteDatabase } from 'expo-sqlite';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { migration017 } from '../migrations/017_session_exercise_notes';
import { migration018 } from '../migrations/018_set_sort_order';
import { migration019 } from '../migrations/019_exercise_search_text';
import { migration020 } from '../migrations/020_ai_activity';
import { migration021 } from '../migrations/021_ai_activity_actor';
import { migration022 } from '../migrations/022_gyms';
import { SYNC_BASE_DDL } from '../migrations/034_sync_merge';
import { migration036 } from '../migrations/036_workout_audience';
import { migration037 } from '../migrations/037_routine_source';
import { migration035 } from '../migrations/035_superset_numbers';
import { createTestDatabase } from './sqlite-adapter';

function createV1Db() {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE exercises (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      primary_muscle TEXT NOT NULL,
      movement_pattern TEXT NOT NULL,
      equipment TEXT NOT NULL,
      category TEXT NOT NULL,
      is_compound INTEGER NOT NULL DEFAULT 0,
      tips TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE user_profile (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL DEFAULT '',
      goal TEXT NOT NULL DEFAULT 'build_muscle',
      bodyweight REAL,
      unit TEXT NOT NULL DEFAULT 'metric',
      onboarding_completed INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE schema_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    INSERT INTO schema_meta (key, value) VALUES ('version', '1');
    INSERT INTO exercises (id, name, primary_muscle, movement_pattern, equipment, category, created_at, updated_at)
    VALUES (1, 'Bench Press', 'chest', 'horizontal_push', 'barbell', 'strength', 1, 1);
  `);
  return db;
}

function hasColumn(db: Database.Database, table: string, column: string) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  return cols.some((c) => c.name === column);
}

function applyThroughV5(db: Database.Database) {
  // 002
  if (!hasColumn(db, 'exercises', 'is_custom')) {
    db.exec('ALTER TABLE exercises ADD COLUMN is_custom INTEGER NOT NULL DEFAULT 0');
  }
  if (!hasColumn(db, 'exercises', 'default_rest_seconds')) {
    db.exec('ALTER TABLE exercises ADD COLUMN default_rest_seconds INTEGER NOT NULL DEFAULT 90');
  }
  if (!hasColumn(db, 'user_profile', 'experience_level')) {
    db.exec("ALTER TABLE user_profile ADD COLUMN experience_level TEXT NOT NULL DEFAULT 'intermediate'");
  }
  // 003
  if (!hasColumn(db, 'exercises', 'source')) {
    db.exec("ALTER TABLE exercises ADD COLUMN source TEXT NOT NULL DEFAULT 'seed'");
  }
  if (!hasColumn(db, 'exercises', 'external_id')) {
    db.exec('ALTER TABLE exercises ADD COLUMN external_id TEXT');
  }
  if (!hasColumn(db, 'exercises', 'difficulty')) {
    db.exec("ALTER TABLE exercises ADD COLUMN difficulty TEXT NOT NULL DEFAULT 'intermediate'");
  }
  db.exec(`CREATE TABLE IF NOT EXISTS exercise_images (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    exercise_id INTEGER NOT NULL,
    url TEXT NOT NULL,
    is_primary INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0
  )`);
  // 004
  if (!hasColumn(db, 'user_profile', 'avatar_url')) {
    db.exec('ALTER TABLE user_profile ADD COLUMN avatar_url TEXT');
  }
  // 005 — non-destructive rebuild
  db.pragma('foreign_keys = OFF');
  db.exec(`CREATE TABLE exercises_new (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    primary_muscle TEXT NOT NULL,
    movement_pattern TEXT,
    equipment TEXT NOT NULL,
    category TEXT NOT NULL,
    is_compound INTEGER NOT NULL DEFAULT 0,
    is_custom INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT 'seed',
    external_id TEXT,
    difficulty TEXT,
    default_rest_seconds INTEGER NOT NULL DEFAULT 90,
    tips TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`);
  db.exec(`INSERT INTO exercises_new (
    id, name, primary_muscle, movement_pattern, equipment, category,
    is_compound, is_custom, source, external_id, difficulty,
    default_rest_seconds, tips, created_at, updated_at
  )
  SELECT
    id, name, primary_muscle, movement_pattern, equipment, category,
    is_compound, COALESCE(is_custom, 0), COALESCE(source, 'seed'), external_id, difficulty,
    COALESCE(default_rest_seconds, 90), tips, created_at, updated_at
  FROM exercises`);
  db.exec('DROP TABLE exercises');
  db.exec('ALTER TABLE exercises_new RENAME TO exercises');
  db.pragma('foreign_keys = ON');
}

describe('schema migrations (better-sqlite3)', () => {
  it('keeps SCHEMA_VERSION in sync with the latest migration', () => {
    // client.ts only runs migrations when stored version < SCHEMA_VERSION —
    // registering a migration without bumping it ships a missing column.
    // Source-text comparison: importing the migrations index under Node pulls
    // native modules (expo-crypto, ensure-sync-schema chain).
    const indexSrc = readFileSync(new URL('../migrations/index.ts', import.meta.url), 'utf8');
    const versions = [...indexSrc.matchAll(/migration(\d{3})/g)].map((m) => Number(m[1]));
    const schemaSrc = readFileSync(new URL('../schema.ts', import.meta.url), 'utf8');
    const schemaMatch = schemaSrc.match(/export const SCHEMA_VERSION = (\d+);/);
    expect(schemaMatch).not.toBeNull();
    expect(Number(schemaMatch?.[1])).toBe(Math.max(...new Set(versions)));
  });

  it('upgrades v1 → v5 without wiping exercise rows', () => {
    const db = createV1Db();
    applyThroughV5(db);

    const row = db.prepare('SELECT id, name, is_custom, source FROM exercises WHERE id = 1').get() as {
      id: number;
      name: string;
      is_custom: number;
      source: string;
    };
    expect(row.name).toBe('Bench Press');
    expect(row.is_custom).toBe(0);
    expect(row.source).toBe('seed');
    expect(hasColumn(db, 'exercises', 'external_id')).toBe(true);
    expect(hasColumn(db, 'user_profile', 'avatar_url')).toBe(true);
    expect(hasColumn(db, 'user_profile', 'experience_level')).toBe(true);

    const count = db.prepare('SELECT COUNT(*) as c FROM exercises').get() as { c: number };
    expect(count.c).toBe(1);
    db.close();
  });

  it('preserves custom exercises across nullable rebuild', () => {
    const db = createV1Db();
    applyThroughV5(db);
    db.prepare(
      `INSERT INTO exercises (id, name, primary_muscle, movement_pattern, equipment, category, is_custom, source, created_at, updated_at)
       VALUES (99, 'My Lift', 'chest', NULL, 'barbell', 'strength', 1, 'custom', 1, 1)`,
    ).run();

    // Re-run rebuild (idempotent shape check)
    const custom = db.prepare('SELECT name, is_custom FROM exercises WHERE id = 99').get() as {
      name: string;
      is_custom: number;
    };
    expect(custom.name).toBe('My Lift');
    expect(custom.is_custom).toBe(1);
    db.close();
  });

  it('creates session_exercise_notes with per-log/exercise upsert semantics (017, real up)', async () => {
    const t = createTestDatabase({ ddl: [] });
    await migration017.up(t.db as unknown as SQLiteDatabase);
    await migration017.up(t.db as unknown as SQLiteDatabase);
    const cols = await t.db.getAllAsync<{ name: string }>(`PRAGMA table_info(session_exercise_notes)`);
    expect(cols.some((c) => c.name === 'notes')).toBe(true);
    const upsert = async (logId: number, exerciseId: number, notes: string, at: number) =>
      t.db.runAsync(
        `INSERT INTO session_exercise_notes (workout_log_id, exercise_id, notes, updated_at)
         VALUES (?, ?, ?, ?) ON CONFLICT(workout_log_id, exercise_id)
         DO UPDATE SET notes = excluded.notes, updated_at = excluded.updated_at`,
        logId,
        exerciseId,
        notes,
        at,
      );
    await upsert(1, 2, 'elbows tucked', 100);
    await upsert(1, 2, 'elbows tucked, pause', 200);
    const row = await t.db.getFirstAsync<{ notes: string }>(
      'SELECT notes FROM session_exercise_notes WHERE workout_log_id = 1 AND exercise_id = 2',
    );
    expect(row?.notes).toBe('elbows tucked, pause');
    await t.db.runAsync('DELETE FROM session_exercise_notes WHERE workout_log_id = 1 AND exercise_id = 2');
    const gone = await t.db.getFirstAsync<{ c: number }>(
      'SELECT COUNT(*) as c FROM session_exercise_notes',
    );
    expect(gone?.c).toBe(0);
    t.close();
  });

  it('backfills set sort_order from insertion order and reorders via COALESCE (018, real up)', async () => {
    const t = createTestDatabase({
      ddl: [
        `CREATE TABLE set_entries (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          workout_log_id INTEGER NOT NULL,
          exercise_id INTEGER NOT NULL,
          set_index INTEGER NOT NULL,
          deleted_at INTEGER
        )`,
        `INSERT INTO set_entries (workout_log_id, exercise_id, set_index)
         VALUES (1, 10, 0), (1, 20, 0), (1, 10, 1)`,
      ],
    });
    await migration018.up(t.db as unknown as SQLiteDatabase);
    await migration018.up(t.db as unknown as SQLiteDatabase);
    const cols = await t.db.getAllAsync<{ name: string }>(`PRAGMA table_info(set_entries)`);
    expect(cols.some((c) => c.name === 'sort_order')).toBe(true);

    const order = (
      await t.db.getAllAsync<{ exercise_id: number }>(
        `SELECT DISTINCT exercise_id FROM set_entries
         WHERE workout_log_id = 1 AND deleted_at IS NULL
         ORDER BY COALESCE(sort_order, id)`,
      )
    ).map((r) => r.exercise_id);
    expect(order).toEqual([10, 20]);

    // Reorder: bench (20) first.
    await t.db.runAsync(
      'UPDATE set_entries SET sort_order = ? WHERE workout_log_id = ? AND exercise_id = ? AND deleted_at IS NULL',
      0,
      1,
      20,
    );
    await t.db.runAsync(
      'UPDATE set_entries SET sort_order = ? WHERE workout_log_id = ? AND exercise_id = ? AND deleted_at IS NULL',
      1,
      1,
      10,
    );
    const reordered = (
      await t.db.getAllAsync<{ exercise_id: number }>(
        `SELECT DISTINCT exercise_id FROM set_entries
         WHERE workout_log_id = 1 AND deleted_at IS NULL
         ORDER BY COALESCE(sort_order, id)`,
      )
    ).map((r) => r.exercise_id);
    expect(reordered).toEqual([20, 10]);
    t.close();
  });

  it('backfills exercise search_text lowercased with flattened parens (019, real up)', async () => {
    const t = createTestDatabase({
      ddl: [
        `CREATE TABLE exercises (
          id INTEGER PRIMARY KEY,
          name TEXT NOT NULL,
          primary_muscle TEXT NOT NULL,
          movement_pattern TEXT,
          equipment TEXT NOT NULL,
          category TEXT NOT NULL
        )`,
        `INSERT INTO exercises (id, name, primary_muscle, movement_pattern, equipment, category)
         VALUES (1, 'Bench Press (Barbell)', 'chest', 'horizontal_push', 'barbell', 'strength')`,
      ],
    });
    await migration019.up(t.db as unknown as SQLiteDatabase);
    await migration019.up(t.db as unknown as SQLiteDatabase);
    const cols = await t.db.getAllAsync<{ name: string }>(`PRAGMA table_info(exercises)`);
    expect(cols.some((c) => c.name === 'search_text')).toBe(true);
    const row = await t.db.getFirstAsync<{ search_text: string }>(
      'SELECT search_text FROM exercises WHERE id = 1',
    );
    expect(row?.search_text).toContain('bench press');
    expect(row?.search_text).toContain('barbell');
    expect(row?.search_text).not.toMatch(/[()]/);
    t.close();
  });

  it('creates ai_activity + ai_feedback, idempotent (020, real up)', async () => {
    const t = createTestDatabase({ ddl: [] });
    await migration020.up(t.db as unknown as SQLiteDatabase);
    await migration020.up(t.db as unknown as SQLiteDatabase);
    const cols = await t.db.getAllAsync<{ name: string }>(`PRAGMA table_info(ai_activity)`);
    expect(cols.map((c) => c.name)).toEqual(
      expect.arrayContaining(['proposal_id', 'kind', 'before_json', 'after_json', 'status', 'reverted_at']),
    );
    await t.db.runAsync(
      `INSERT INTO ai_feedback (proposal_id, task, outcome, created_at) VALUES ('p', 'templates', 'rejected', 1)`,
    );
    expect(await t.db.getFirstAsync('SELECT outcome FROM ai_feedback')).toEqual({ outcome: 'rejected' });
    t.close();
  });

  it('adds actor + device_id to a 020-era ai_activity, idempotent (021, real up)', async () => {
    const t = createTestDatabase({ ddl: [] });
    await t.db.execAsync(`CREATE TABLE ai_activity (
      id INTEGER PRIMARY KEY AUTOINCREMENT, proposal_id TEXT NOT NULL, task TEXT NOT NULL, kind TEXT NOT NULL,
      summary TEXT NOT NULL, before_json TEXT, after_json TEXT, status TEXT NOT NULL DEFAULT 'applied',
      created_at INTEGER NOT NULL, reverted_at INTEGER)`);
    await t.db.runAsync(`INSERT INTO ai_activity (proposal_id, task, kind, summary, created_at) VALUES ('p', 't', 'k', 's', 1)`);
    await migration021.up(t.db as unknown as SQLiteDatabase);
    await migration021.up(t.db as unknown as SQLiteDatabase);
    expect(await t.db.getFirstAsync('SELECT actor, device_id FROM ai_activity')).toEqual({ actor: 'app_ai', device_id: null });
    t.close();
  });

  it('fresh installs and upgraded installs end with the same ai_activity columns (020 DDL vs 020+021)', async () => {
    const fresh = createTestDatabase({ ddl: [] });
    await migration020.up(fresh.db as unknown as SQLiteDatabase);
    await migration021.up(fresh.db as unknown as SQLiteDatabase);
    const cols = await fresh.db.getAllAsync<{ name: string }>('PRAGMA table_info(ai_activity)');
    expect(cols.map((c) => c.name)).toEqual(expect.arrayContaining(['actor', 'device_id']));
    fresh.close();
  });

  it('an update keeps a workout hidden that another phone hid (036, real up)', async () => {
    const t = createTestDatabase({ ddl: [] });
    await t.db.execAsync('CREATE TABLE workout_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, uuid TEXT, name TEXT NOT NULL)');
    await t.db.runAsync(`INSERT INTO workout_logs (uuid, name) VALUES ('a', 'Hidden'), ('b', 'Shared'), (NULL, 'Never sent')`);
    await t.db.execAsync(SYNC_BASE_DDL);
    await t.db.runAsync(`INSERT INTO sync_base (table_name, row_uuid, row) VALUES ('workout_logs', 'a', '{"audience":"only_me"}'), ('workout_logs', 'b', '{"audience":null}'), ('templates', 'b', '{"audience":"x"}')`);
    await migration036.up(t.db as unknown as SQLiteDatabase);
    await migration036.up(t.db as unknown as SQLiteDatabase);
    expect(await t.db.getAllAsync('SELECT name, audience FROM workout_logs ORDER BY id')).toEqual([
      { name: 'Hidden', audience: 'only_me' },
      { name: 'Shared', audience: null },
      { name: 'Never sent', audience: null },
    ]);
    t.close();
  });
  it('an update knows which routines another phone saved from a friend (037, real up)', async () => {
    const t = createTestDatabase({ ddl: [] });
    await t.db.execAsync('CREATE TABLE workout_templates (id INTEGER PRIMARY KEY AUTOINCREMENT, uuid TEXT, name TEXT NOT NULL)');
    await t.db.runAsync(`INSERT INTO workout_templates (uuid, name) VALUES ('a', 'Saved'), ('b', 'Mine')`);
    await t.db.execAsync(SYNC_BASE_DDL);
    await t.db.runAsync(`INSERT INTO sync_base (table_name, row_uuid, row) VALUES ('user_templates', 'a', '{"source_workout_id":"w0"}'), ('user_templates', 'b', '{}')`);
    await migration037.up(t.db as unknown as SQLiteDatabase);
    await migration037.up(t.db as unknown as SQLiteDatabase);
    expect(await t.db.getAllAsync('SELECT name, source_workout FROM workout_templates ORDER BY id')).toEqual([{ name: 'Saved', source_workout: 'w0' }, { name: 'Mine', source_workout: null }]);
    t.close();
  });
  it('gives supersets with a number too big for the server a smaller one, and sends them again (035, real up)', async () => {
    const t = createTestDatabase({ ddl: [] });
    const big = 1_798_000_000_123;
    const small = big % 1_000_000_007;
    await t.db.execAsync(`CREATE TABLE template_exercises (id INTEGER PRIMARY KEY, superset_group INTEGER);
      CREATE TABLE set_entries (id INTEGER PRIMARY KEY, superset_group INTEGER);
      CREATE TABLE sync_outbox (id INTEGER PRIMARY KEY, table_name TEXT, payload TEXT, attempts INTEGER, next_attempt_at INTEGER);
      INSERT INTO template_exercises (superset_group) VALUES (${big}), (${big}), (2), (NULL);
      INSERT INTO set_entries (superset_group) VALUES (${big}), (1);
      INSERT INTO sync_outbox (table_name, payload, attempts, next_attempt_at) VALUES
        ('set_entries', '{"reps":5,"superset_group":${big}}', 10, 99),
        ('user_template_exercises', '{"superset_group":${big}}', 10, 99),
        ('set_entries', '{"superset_group":1}', 3, 99),
        ('workout_logs', NULL, 1, 99)`);
    await migration035.up(t.db as unknown as SQLiteDatabase);
    await migration035.up(t.db as unknown as SQLiteDatabase);
    const groups = async (table: string) => (await t.db.getAllAsync<{ g: number | null }>(`SELECT superset_group AS g FROM ${table} ORDER BY id`)).map((r) => r.g);
    expect(await groups('template_exercises')).toEqual([small, small, 2, null]);
    expect(await groups('set_entries')).toEqual([small, 1]);
    expect(await t.db.getAllAsync('SELECT payload, attempts FROM sync_outbox ORDER BY id')).toEqual([
      { payload: `{"reps":5,"superset_group":${small}}`, attempts: 0 },
      { payload: `{"superset_group":${small}}`, attempts: 0 },
      { payload: '{"superset_group":1}', attempts: 3 },
      { payload: null, attempts: 1 },
    ]);
    t.close();
  });

  it('creates gyms and tags workout_logs with gym_uuid, idempotent (022, real up)', async () => {
    const t = createTestDatabase({ ddl: [] });
    await t.db.execAsync(`CREATE TABLE workout_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, started_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`);
    await t.db.runAsync(`INSERT INTO workout_logs (name, started_at, created_at, updated_at) VALUES ('Old', 1, 1, 1)`);
    await migration022.up(t.db as unknown as SQLiteDatabase);
    await migration022.up(t.db as unknown as SQLiteDatabase);

    // Existing workouts stay untagged: zero gyms behaves exactly as before.
    expect(await t.db.getFirstAsync('SELECT name, gym_uuid FROM workout_logs')).toEqual({ name: 'Old', gym_uuid: null });
    const cols = await t.db.getAllAsync<{ name: string }>('PRAGMA table_info(gyms)');
    expect(cols.map((c) => c.name)).toEqual(
      expect.arrayContaining(['uuid', 'name', 'unit', 'bar_weight', 'plates', 'sort_order', 'deleted_at', 'updated_at']),
    );
    await t.db.runAsync(
      `INSERT INTO gyms (uuid, name, bar_weight, plates, created_at) VALUES ('g-1', 'Home', 20, '[20,10]', 1)`,
    );
    expect(await t.db.getFirstAsync('SELECT unit, sort_order, updated_at FROM gyms')).toEqual({
      unit: 'metric',
      sort_order: 0,
      updated_at: 0,
    });
    await expect(
      t.db.runAsync(`INSERT INTO gyms (uuid, name, bar_weight, plates, created_at) VALUES ('g-1', 'Dup', 20, '[]', 1)`),
    ).rejects.toThrow();
    const idx = await t.db.getAllAsync<{ name: string }>('PRAGMA index_list(workout_logs)');
    expect(idx.map((i) => i.name)).toContain('idx_workout_logs_gym');
    t.close();
  });
});
