/**
 * The real server for the simulator: a throwaway local Postgres (its own data
 * folder and socket, no network port) with supabase/sync-schema.sql loaded.
 * Spoken to through one long-lived `psql`, so no driver is needed. Returns null
 * where Postgres isn't installed.
 */
import { execFileSync, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { PushOp } from '../../mappers';
import type { PushRowResult } from '../../push';
import { SIM_USER, type PageCursor, type Row, type SimServer } from './server';

const SQL_FILE = path.resolve(__dirname, '../../../../supabase/sync-schema.sql');
const PROFILE_FILE = path.resolve(__dirname, '../../../../supabase/profile.sql');

/** What Supabase provides around our own SQL. */
const SUPABASE_STUB = `
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE SCHEMA storage;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS
  $$ SELECT coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
CREATE TABLE storage.objects (bucket_id text, name text);
CREATE FUNCTION storage.foldername(text) RETURNS text[] LANGUAGE sql AS $$ SELECT string_to_array($1, '/') $$;
GRANT USAGE ON SCHEMA public, auth, storage TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
`;

function binDir(): string | null {
  const root = '/usr/lib/postgresql';
  if (existsSync(root)) {
    for (const v of readdirSync(root).sort((a, b) => Number(b) - Number(a))) {
      if (existsSync(path.join(root, v, 'bin/initdb'))) return path.join(root, v, 'bin');
    }
  }
  for (const dir of (process.env.PATH ?? '').split(':')) if (existsSync(path.join(dir, 'initdb'))) return dir;
  return null;
}

const lit = (v: string) => `'${v.replace(/'/g, "''")}'`;

export class PgServer implements SimServer {
  private buffer = '';
  private queue: Promise<unknown> = Promise.resolve();
  private waiting: { resolve: (s: string) => void; reject: (e: Error) => void } | null = null;

  private constructor(
    private readonly dir: string,
    private readonly bin: string,
    private readonly proc: ChildProcessWithoutNullStreams,
    private readonly wrap: (cmd: string, args: string[]) => [string, string[]],
  ) {
    proc.stdout.on('data', (d: Buffer) => {
      this.buffer += d.toString();
      const end = this.buffer.indexOf('\u0001END\n');
      if (end < 0) return;
      const out = this.buffer.slice(0, end);
      this.buffer = this.buffer.slice(end + 5);
      const w = this.waiting;
      this.waiting = null;
      const failed = /^(psql:.*)?(ERROR|FATAL): .*$/m.exec(out);
      if (failed) w?.reject(new Error(failed[0]));
      else w?.resolve(out);
    });
  }

  static async start(schemaFile = SQL_FILE): Promise<PgServer | null> {
    const bin = binDir();
    if (!bin) return null;
    const dir = mkdtempSync(path.join(os.tmpdir(), 'incline-sim-pg-'));
    const root = process.getuid?.() === 0;
    // Postgres refuses to run as root.
    const wrap = (cmd: string, args: string[]): [string, string[]] =>
      root ? ['runuser', ['-u', 'postgres', '--', cmd, ...args]] : [cmd, args];
    const run = (cmd: string, args: string[]) => {
      const [c, a] = wrap(path.join(bin, cmd), args);
      execFileSync(c, a, { stdio: 'pipe', cwd: '/' });
    };
    if (root) {
      chmodSync(dir, 0o700);
      execFileSync('chown', ['postgres', dir]);
    }
    const data = path.join(dir, 'data');
    run('initdb', ['-D', data, '-U', 'postgres', '-A', 'trust', '-E', 'UTF8', '--no-sync']);
    run('pg_ctl', ['-D', data, '-w', '-l', path.join(dir, 'log'), '-o',
      `-k ${dir} -c listen_addresses='' -c fsync=off -c synchronous_commit=off -c full_page_writes=off -c shared_buffers=32MB`, 'start']);
    // Errors go to stdout too, so they arrive in order with the end marker.
    const [c, a] = wrap('sh', ['-c', `exec '${path.join(bin, 'psql')}' -h '${dir}' -U postgres -d postgres -qAtX 2>&1`]);
    const server = new PgServer(dir, bin, spawn(c, a, { cwd: '/' }) as ChildProcessWithoutNullStreams, wrap);
    // Also when a test run is cut short: never leave a database running.
    process.once('exit', server.onExit);
    try {
      await server.sql(SUPABASE_STUB);
      await server.loadSchema(schemaFile);
    } catch (err) {
      await server.stop();
      throw err;
    }
    return server;
  }

  /** Run sync-schema.sql (again). Identity columns come from profile.sql's own ALTERs. */
  async loadSchema(file = SQL_FILE): Promise<void> {
    await this.sql(`SET client_min_messages = warning;\n${readFileSync(file, 'utf8')}`);
    const alters = readFileSync(PROFILE_FILE, 'utf8').match(/^ALTER TABLE (public\.)?profiles ADD COLUMN[^;]*;/gm) ?? [];
    await this.sql(alters.join('\n'));
    await this.sql(`SET ROLE authenticated; SELECT set_config('request.jwt.claims', '{"sub":"${SIM_USER}"}', false);`);
  }

  async asOwner(sql: string): Promise<string> {
    return this.sql(`RESET ROLE;\n${sql}\n;SET ROLE authenticated;`);
  }

  /** One statement batch at a time, in the order asked: sync reads its tables side by side. */
  sql(text: string): Promise<string> {
    const run = this.queue.then(() => this.send(text));
    this.queue = run.catch(() => {});
    return run;
  }

  private send(text: string): Promise<string> {
    return new Promise((resolve, reject) => {
      this.waiting = { resolve, reject };
      this.proc.stdin.write(`${text}\n;\n\\echo '\\001END'\n`);
    });
  }

  private onExit = () => this.shutDown();

  async stop(): Promise<void> {
    process.off('exit', this.onExit);
    this.shutDown();
  }

  private shutDown(): void {
    this.proc.stdin.end();
    const [c, a] = this.wrap(path.join(this.bin, 'pg_ctl'), ['-D', path.join(this.dir, 'data'), '-m', 'immediate', 'stop']);
    execFileSync(c, a, { stdio: 'pipe', cwd: '/' });
    rmSync(this.dir, { recursive: true, force: true });
  }

  async reset(): Promise<void> {
    await this.asOwner(
      `DELETE FROM user_active_program; DELETE FROM user_preferences; DELETE FROM workout_photos; DELETE FROM set_entries;
       DELETE FROM workout_logs; DELETE FROM user_program_workouts; DELETE FROM user_programs; DELETE FROM user_template_exercises;
       DELETE FROM user_templates; DELETE FROM user_exercises; DELETE FROM gyms; DELETE FROM bodyweight_entries;
       DELETE FROM body_measurements; DELETE FROM progression_decisions; DELETE FROM coach_memory; DELETE FROM meal_logs; DELETE FROM profiles`,
    );
  }

  private async json<T>(query: string): Promise<T[]> {
    const out = (await this.sql(`SELECT coalesce(json_agg(q), '[]') FROM (${query}) q`)).trim();
    return JSON.parse(out) as T[];
  }

  push(table: string, ops: PushOp[]): Promise<PushRowResult[]> {
    return this.json<PushRowResult>(`SELECT * FROM sync_push(${lit(table)}, ${lit(JSON.stringify(ops))}::jsonb)`);
  }

  async page(table: string, idCol: string, orderCol: string, after: PageCursor | null, limit: number): Promise<Row[]> {
    let where = 'true';
    if (after) {
      where = after.id == null
        ? `${orderCol} >= ${lit(after.ts)}`
        : `(${orderCol}, ${idCol}) > (${lit(after.ts)}, ${lit(after.id)})`;
    }
    const n = Number.isFinite(limit) ? `LIMIT ${limit}` : '';
    return this.json<Row>(`SELECT * FROM ${table} WHERE ${where} ORDER BY ${orderCol}, ${idCol} ${n}`);
  }

  byIds(table: string, idCol: string, ids: string[]): Promise<Row[]> {
    return this.json<Row>(`SELECT * FROM ${table} WHERE ${idCol} IN (${ids.map(lit).join(',')})`);
  }
}
