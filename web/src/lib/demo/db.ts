import type { SupabaseClient } from "@supabase/supabase-js";

import { DEMO } from "./flag";
import { demoTables } from "./fixtures";
import { fakeFriends } from "./friends.mjs";

/**
 * A small in-memory stand-in for the Supabase client, enough for the query
 * shapes this app uses (eq / is / in / not / gt(e) / lt(e) / or / contains /
 * order / limit / range / single / count, plus insert / update / upsert /
 * delete). Demo mode only (lib/demo/flag.ts). Writes last until the dev
 * server restarts, so edit flows can be walked end to end.
 */

type Row = Record<string, unknown>;

/**
 * INCLINE_DEMO_LATENCY=100 makes every query take that many ms, like a laptop
 * talking to the real database in Singapore, so calls that wait on each other
 * show up when timing a page.
 */
const LATENCY = Number(process.env.INCLINE_DEMO_LATENCY) || 0;
type Tables = Record<string, Row[]>;

const g = globalThis as unknown as { __inclineDemoDb?: Tables; __inclineDemoFriends?: ReturnType<typeof fakeFriends> };
function db(): Tables {
  g.__inclineDemoDb ??= demoTables(DEMO === "empty");
  return g.__inclineDemoDb;
}

type Pred = (r: Row) => boolean;

/** The real server never hands out more than this per request, and doesn't say so. */
const MAX_ROWS = 1000;

/** A column, or one of a joined row ("workout_logs.started_at"). */
function val(r: Row, c: string): unknown {
  const dot = c.indexOf(".");
  return dot < 0 ? r[c] : (r[c.slice(0, dot)] as Row | undefined)?.[c.slice(dot + 1)];
}

function cmp(a: unknown, b: unknown): number {
  if (a == null && b == null) return 0;
  if (a == null) return -1;
  if (b == null) return 1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
}

function literal(v: string): unknown {
  if (v === "null") return null;
  if (v === "true") return true;
  if (v === "false") return false;
  return v;
}

function ilike(value: unknown, pattern: string): boolean {
  const re = new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".")}$`, "i");
  return re.test(String(value ?? ""));
}

/** PostgREST `or` filter: "a.eq.x,b.is.null,c.ilike.%t%". */
function orPred(expr: string): Pred {
  const parts = expr.split(",").map((p) => {
    const [col, op, ...rest] = p.split(".");
    const val = rest.join(".");
    return (r: Row) => {
      const v = r[col!];
      if (op === "eq") return String(v) === val;
      if (op === "is") return val === "null" ? v == null : v === literal(val);
      if (op === "ilike") return ilike(v, val);
      if (op === "neq") return String(v) !== val;
      return false;
    };
  });
  return (r) => parts.some((p) => p(r));
}

class Query implements PromiseLike<{ data: unknown; error: null | { message: string }; count: number | null }> {
  private preds: Pred[] = [];
  private orders: { col: string; asc: boolean }[] = [];
  private lim: number | null = null;
  private from = 0;
  private one: "single" | "maybe" | null = null;
  private op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  private payload: Row[] = [];
  private conflict: string[] = ["id"];
  private wantCount = false;
  private head = false;
  private returning = false;
  private withLog = false;

  constructor(private readonly table: string) {}

  select(cols?: string, opts?: { count?: string; head?: boolean }) {
    if (this.op === "select") {
      this.withLog = !!cols?.includes("workout_logs!inner(");
      this.wantCount = !!opts?.count;
      this.head = !!opts?.head;
    } else this.returning = true;
    return this;
  }
  insert(rows: Row | Row[]) {
    this.op = "insert";
    this.payload = Array.isArray(rows) ? rows : [rows];
    return this;
  }
  upsert(rows: Row | Row[], opts?: { onConflict?: string }) {
    this.op = "upsert";
    this.payload = Array.isArray(rows) ? rows : [rows];
    if (opts?.onConflict) this.conflict = opts.onConflict.split(",").map((s) => s.trim());
    return this;
  }
  update(values: Row) {
    this.op = "update";
    this.payload = [values];
    return this;
  }
  delete() {
    this.op = "delete";
    return this;
  }
  eq(c: string, v: unknown) {
    this.preds.push((r) => val(r, c) === v || (val(r, c) != null && v != null && String(val(r, c)) === String(v)));
    return this;
  }
  neq(c: string, v: unknown) {
    this.preds.push((r) => String(val(r, c)) !== String(v));
    return this;
  }
  is(c: string, v: unknown) {
    this.preds.push((r) => (v === null ? val(r, c) == null : val(r, c) === v));
    return this;
  }
  in(c: string, vs: readonly unknown[]) {
    const set = new Set(vs.map(String));
    this.preds.push((r) => val(r, c) != null && set.has(String(val(r, c))));
    return this;
  }
  not(c: string, op: string, v: unknown) {
    if (op === "is") this.preds.push((r) => (v === null ? val(r, c) != null : val(r, c) !== v));
    else if (op === "eq") this.preds.push((r) => String(r[c]) !== String(v));
    else if (op === "in") {
      const set = new Set(String(v).replace(/^\(|\)$/g, "").split(",").map((s) => s.replace(/"/g, "").trim()));
      this.preds.push((r) => !set.has(String(r[c])));
    }
    return this;
  }
  gt(c: string, v: unknown) {
    this.preds.push((r) => val(r, c) != null && cmp(val(r, c), v) > 0);
    return this;
  }
  gte(c: string, v: unknown) {
    this.preds.push((r) => val(r, c) != null && cmp(val(r, c), v) >= 0);
    return this;
  }
  lt(c: string, v: unknown) {
    this.preds.push((r) => val(r, c) != null && cmp(val(r, c), v) < 0);
    return this;
  }
  lte(c: string, v: unknown) {
    this.preds.push((r) => val(r, c) != null && cmp(val(r, c), v) <= 0);
    return this;
  }
  ilike(c: string, p: string) {
    this.preds.push((r) => ilike(r[c], p));
    return this;
  }
  or(expr: string) {
    this.preds.push(orPred(expr));
    return this;
  }
  contains(c: string, vs: unknown) {
    this.preds.push((r) => Array.isArray(r[c]) && Array.isArray(vs) && vs.every((v) => (r[c] as unknown[]).includes(v)));
    return this;
  }
  order(col: string, opts?: { ascending?: boolean }) {
    this.orders.push({ col, asc: opts?.ascending !== false });
    return this;
  }
  limit(n: number) {
    this.lim = n;
    return this;
  }
  range(a: number, b: number) {
    this.from = a;
    this.lim = b - a + 1;
    return this;
  }
  single() {
    this.one = "single";
    return this;
  }
  maybeSingle() {
    this.one = "maybe";
    return this;
  }
  abortSignal() {
    return this;
  }

  private run(): { data: unknown; error: null | { message: string }; count: number | null } {
    const tables = db();
    const all = (tables[this.table] ??= []);
    const match = (r: Row) => this.preds.every((p) => p(r));

    if (this.op === "insert" || this.op === "upsert") {
      const out: Row[] = [];
      for (const row of this.payload) {
        const existing = this.op === "upsert" ? all.find((r) => this.conflict.every((k) => String(r[k]) === String(row[k]))) : undefined;
        if (existing) {
          Object.assign(existing, row);
          out.push(existing);
        } else {
          const fresh = { id: row.id ?? crypto.randomUUID(), created_at: new Date().toISOString(), deleted_at: null, ...row };
          all.push(fresh);
          out.push(fresh);
        }
      }
      return this.finish(out);
    }
    if (this.op === "update") {
      const out = all.filter(match);
      for (const r of out) Object.assign(r, this.payload[0]);
      return this.finish(out);
    }
    if (this.op === "delete") {
      const out = all.filter(match);
      tables[this.table] = all.filter((r) => !match(r));
      return this.finish(out);
    }

    let rows = all;
    if (this.withLog) {
      const logs = new Map((tables.workout_logs ?? []).map((l) => [l.id, l]));
      rows = all.flatMap((r) => (logs.has(r.workout_log_id) ? [{ ...r, workout_logs: logs.get(r.workout_log_id) }] : []));
    }
    rows = rows.filter(match);
    const count = rows.length;
    if (this.orders.length) {
      rows = [...rows].sort((a, b) => {
        for (const o of this.orders) {
          const d = cmp(a[o.col], b[o.col]);
          if (d) return o.asc ? d : -d;
        }
        return 0;
      });
    }
    rows = rows.slice(this.from, this.from + Math.min(this.lim ?? MAX_ROWS, MAX_ROWS));
    if (this.head) return { data: null, error: null, count };
    const copy = rows.map((r) => structuredClone(r));
    if (this.one) {
      if (this.one === "single" && copy.length !== 1) return { data: null, error: { message: "demo: expected one row" }, count: null };
      return { data: copy[0] ?? null, error: null, count: this.wantCount ? count : null };
    }
    return { data: copy, error: null, count: this.wantCount ? count : null };
  }

  private finish(rows: Row[]) {
    const data = this.returning ? (this.one ? (rows[0] ?? null) : rows.map((r) => structuredClone(r))) : null;
    return { data, error: null, count: null };
  }

  then<A = { data: unknown; error: null | { message: string }; count: number | null }, B = never>(
    ok?: ((v: { data: unknown; error: null | { message: string }; count: number | null }) => A | PromiseLike<A>) | null,
    bad?: ((e: unknown) => B | PromiseLike<B>) | null,
  ): PromiseLike<A | B> {
    try {
      const result = this.run();
      return (LATENCY ? new Promise<typeof result>((r) => setTimeout(() => r(result), LATENCY)) : Promise.resolve(result)).then(ok, bad);
    } catch (e) {
      return Promise.reject(e).then(ok, bad);
    }
  }
}

export function demoClient(): SupabaseClient {
  const client = {
    from: (table: string) => new Query(table),
    rpc: async (name: string, args: Row) => {
      const coach = (db().relationships ??= []).find((r) => r.id === args.p_id && r.status !== "ended");
      if (name.startsWith("coach_")) {
        if (!coach) return { data: false, error: null };
        if (name === "coach_set_scope") coach.scopes = [...(coach.scopes as string[]).filter((s) => s !== args.p_scope), ...(args.p_on ? [args.p_scope] : [])];
        else if (name === "coach_answer" && args.p_accept) Object.assign(coach, { status: "active", scopes: args.p_scopes, answered_at: new Date().toISOString() });
        else Object.assign(coach, { status: "ended", scopes: [] });
        return { data: true, error: null };
      }
      if (name.startsWith("social_")) return { data: (g.__inclineDemoFriends ??= fakeFriends(true))(name, args), error: null };
      if (name !== "thread_send") return { data: null, error: { message: "Not available in demo mode" } };
      const now = new Date().toISOString();
      const threads = (db().threads ??= []);
      const messages = (db().thread_messages ??= []);
      const open = threads.find((t) => t.id === args.p_thread);
      if (open) Object.assign(open, { status: "open", updated_at: now });
      else threads.push({ id: args.p_thread, topic: args.p_topic, subject: null, status: "open", created_at: now, updated_at: now });
      messages.push({ id: args.p_id, thread_id: args.p_thread, seq: messages.length + 1, from_team: false, body: args.p_body, created_at: now });
      return { data: null, error: null };
    },
  };
  return client as unknown as SupabaseClient;
}
