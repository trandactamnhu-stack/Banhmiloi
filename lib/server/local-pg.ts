import fs from "fs";
import path from "path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PGlite } from "@electric-sql/pglite";

type FilterOp =
  | { type: "eq"; col: string; val: unknown }
  | { type: "neq"; col: string; val: unknown }
  | { type: "in"; col: string; val: unknown[] }
  | { type: "is"; col: string; val: null | boolean }
  | { type: "ilike"; col: string; val: string };

interface QueryResult<T = unknown> {
  data: T;
  error: { message: string; code?: string } | null;
  count?: number | null;
}

const DATE_ONLY_COLUMNS = new Set(["business_date"]);

function normalizeRow(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (v instanceof Date) {
      if (DATE_ONLY_COLUMNS.has(k)) {
        const y = v.getFullYear();
        const m = String(v.getMonth() + 1).padStart(2, "0");
        const d = String(v.getDate()).padStart(2, "0");
        out[k] = `${y}-${m}-${d}`;
      } else {
        out[k] = v.toISOString();
      }
    } else {
      out[k] = v;
    }
  }
  return out;
}

function sanitizeIdent(ident: string): string {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(ident)) {
    throw new Error(`Invalid SQL identifier: ${ident}`);
  }
  return `"${ident}"`;
}

function sanitizeColumns(cols: string): string {
  const trimmed = cols.trim();
  if (!trimmed || trimmed === "*") return "*";
  return trimmed
    .split(",")
    .map((c) => sanitizeIdent(c.trim()))
    .join(", ");
}

function serializeParam(val: unknown): unknown {
  if (val === undefined) return null;
  if (val === null) return null;
  if (val instanceof Date) return val.toISOString();
  if (typeof val === "object") {
    // Pass plain objects as JSON string for jsonb columns
    if (!Array.isArray(val)) return JSON.stringify(val);
    return val;
  }
  return val;
}

declare global {
  var __loiLocalPgPromise: Promise<PGlite> | undefined;
}

async function getPgliteInstance(): Promise<PGlite> {
  if (!globalThis.__loiLocalPgPromise) {
    globalThis.__loiLocalPgPromise = (async () => {
      const dataDir = path.join(process.cwd(), ".local-pgdata");
      const db = new PGlite(dataDir);
      await db.waitReady;

      const check = await db.query<{ reg: string | null }>(
        `select to_regclass('public.employees')::text as reg`
      );
      if (!check.rows[0]?.reg) {
        const migrationsDir = path.join(process.cwd(), "supabase", "migrations");
        const files = fs
          .readdirSync(migrationsDir)
          .filter((f) => f.endsWith(".sql"))
          .sort();

        for (const file of files) {
          let sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
          // PostgreSQL 17 has built-in gen_random_uuid(); skip pgcrypto extension if unavailable in PGlite
          sql = sql.replace(/create\s+extension\s+if\s+not\s+exists\s+pgcrypto\s*;/gi, "");
          await db.exec(sql);
        }

        const seedPath = path.join(process.cwd(), "supabase", "seed.sql");
        if (fs.existsSync(seedPath)) {
          const seedSql = fs.readFileSync(seedPath, "utf8");
          await db.exec(seedSql);
        }
      }

      return db;
    })();
  }
  return globalThis.__loiLocalPgPromise;
}

class LocalQueryBuilder {
  private action: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  private selectCols = "*";
  private wantReturning = false;
  private countExact = false;
  private payload: Record<string, unknown>[] = [];
  private upsertOpts: { onConflict?: string; ignoreDuplicates?: boolean } = {};
  private filters: FilterOp[] = [];
  private orders: Array<{ col: string; asc: boolean }> = [];
  private limitVal: number | null = null;
  private rangeVal: { from: number; to: number } | null = null;
  private mode: "many" | "single" | "maybeSingle" = "many";

  constructor(private table: string) {}

  select(columns = "*", opts?: { count?: "exact" }) {
    if (this.action === "select") {
      this.selectCols = columns;
      this.countExact = opts?.count === "exact";
    } else {
      this.selectCols = columns;
      this.wantReturning = true;
    }
    return this;
  }

  insert(rows: Record<string, unknown> | Record<string, unknown>[]) {
    this.action = "insert";
    this.payload = Array.isArray(rows) ? rows : [rows];
    return this;
  }

  update(values: Record<string, unknown>) {
    this.action = "update";
    this.payload = [values];
    return this;
  }

  upsert(
    rows: Record<string, unknown> | Record<string, unknown>[],
    opts?: { onConflict?: string; ignoreDuplicates?: boolean }
  ) {
    this.action = "upsert";
    this.payload = Array.isArray(rows) ? rows : [rows];
    this.upsertOpts = opts ?? {};
    return this;
  }

  delete() {
    this.action = "delete";
    return this;
  }

  eq(col: string, val: unknown) {
    this.filters.push({ type: "eq", col, val });
    return this;
  }

  neq(col: string, val: unknown) {
    this.filters.push({ type: "neq", col, val });
    return this;
  }

  in(col: string, val: unknown[]) {
    this.filters.push({ type: "in", col, val });
    return this;
  }

  is(col: string, val: null | boolean) {
    this.filters.push({ type: "is", col, val });
    return this;
  }

  ilike(col: string, val: string) {
    this.filters.push({ type: "ilike", col, val });
    return this;
  }

  order(col: string, opts?: { ascending?: boolean }) {
    this.orders.push({ col, asc: opts?.ascending !== false });
    return this;
  }

  limit(n: number) {
    this.limitVal = n;
    return this;
  }

  range(from: number, to: number) {
    this.rangeVal = { from, to };
    return this;
  }

  single() {
    this.mode = "single";
    return this;
  }

  maybeSingle() {
    this.mode = "maybeSingle";
    return this;
  }

  private buildWhere(params: unknown[]): string {
    if (this.filters.length === 0) return "";
    const parts: string[] = [];

    for (const f of this.filters) {
      const col = sanitizeIdent(f.col);
      if (f.type === "eq") {
        params.push(serializeParam(f.val));
        parts.push(`${col} = $${params.length}`);
      } else if (f.type === "neq") {
        params.push(serializeParam(f.val));
        parts.push(`${col} <> $${params.length}`);
      } else if (f.type === "is") {
        if (f.val === null) parts.push(`${col} is null`);
        else parts.push(`${col} is ${f.val ? "true" : "false"}`);
      } else if (f.type === "ilike") {
        params.push(f.val);
        parts.push(`${col} ilike $${params.length}`);
      } else if (f.type === "in") {
        if (f.val.length === 0) {
          parts.push("1 = 0");
        } else {
          const placeholders = f.val.map((v) => {
            params.push(serializeParam(v));
            return `$${params.length}`;
          });
          parts.push(`${col} in (${placeholders.join(", ")})`);
        }
      }
    }

    return ` where ${parts.join(" and ")}`;
  }

  private async execute(): Promise<QueryResult> {
    try {
      const db = await getPgliteInstance();
      const tbl = `public.${sanitizeIdent(this.table)}`;
      const cols = sanitizeColumns(this.selectCols);
      const params: unknown[] = [];

      if (this.action === "select") {
        const where = this.buildWhere(params);
        let totalCount: number | null = null;
        if (this.countExact) {
          const countRes = await db.query<{ cnt: string }>(
            `select count(*)::text as cnt from ${tbl}${where}`,
            params
          );
          totalCount = Number(countRes.rows[0]?.cnt ?? 0);
        }

        let sql = `select ${cols} from ${tbl}${where}`;
        if (this.orders.length > 0) {
          sql +=
            " order by " +
            this.orders
              .map((o) => `${sanitizeIdent(o.col)} ${o.asc ? "asc" : "desc"}`)
              .join(", ");
        }
        if (this.rangeVal) {
          const limit = Math.max(0, this.rangeVal.to - this.rangeVal.from + 1);
          sql += ` limit ${limit} offset ${this.rangeVal.from}`;
        } else if (this.limitVal !== null) {
          sql += ` limit ${this.limitVal}`;
        }

        const res = await db.query<Record<string, unknown>>(sql, params);
        const rows = res.rows.map(normalizeRow);
        return this.formatResult(rows, totalCount);
      }

      if (this.action === "insert" || this.action === "upsert") {
        if (this.payload.length === 0) {
          return this.formatResult([]);
        }
        const keys = Array.from(
          new Set(this.payload.flatMap((row) => Object.keys(row)))
        );
        const colSql = keys.map(sanitizeIdent).join(", ");
        const valueTuples = this.payload.map((row) => {
          const placeholders = keys.map((k) => {
            params.push(serializeParam(row[k]));
            return `$${params.length}`;
          });
          return `(${placeholders.join(", ")})`;
        });

        let sql = `insert into ${tbl} (${colSql}) values ${valueTuples.join(", ")}`;
        if (this.action === "upsert" && this.upsertOpts.onConflict) {
          const conflictCols = this.upsertOpts.onConflict
            .split(",")
            .map((c) => sanitizeIdent(c.trim()))
            .join(", ");
          if (this.upsertOpts.ignoreDuplicates) {
            sql += ` on conflict (${conflictCols}) do nothing`;
          } else {
            const updates = keys
              .map((k) => `${sanitizeIdent(k)} = excluded.${sanitizeIdent(k)}`)
              .join(", ");
            sql += ` on conflict (${conflictCols}) do update set ${updates}`;
          }
        }
        if (this.wantReturning) {
          sql += ` returning ${cols}`;
        }

        const res = await db.query<Record<string, unknown>>(sql, params);
        const rows = res.rows.map(normalizeRow);
        return this.formatResult(rows);
      }

      if (this.action === "update") {
        const values = this.payload[0] ?? {};
        const setParts = Object.entries(values).map(([k, v]) => {
          params.push(serializeParam(v));
          return `${sanitizeIdent(k)} = $${params.length}`;
        });
        const where = this.buildWhere(params);
        let sql = `update ${tbl} set ${setParts.join(", ")}${where}`;
        if (this.wantReturning) {
          sql += ` returning ${cols}`;
        }
        const res = await db.query<Record<string, unknown>>(sql, params);
        const rows = res.rows.map(normalizeRow);
        return this.formatResult(rows);
      }

      // delete
      const where = this.buildWhere(params);
      let sql = `delete from ${tbl}${where}`;
      if (this.wantReturning) {
        sql += ` returning ${cols}`;
      }
      const res = await db.query<Record<string, unknown>>(sql, params);
      const rows = res.rows.map(normalizeRow);
      return this.formatResult(rows);
    } catch (err) {
      const pgErr = err as { message?: string; code?: string };
      return {
        data: null,
        error: {
          message: pgErr.message || "Local PostgreSQL query error",
          code: pgErr.code,
        },
      };
    }
  }

  private formatResult(
    rows: Record<string, unknown>[],
    count?: number | null
  ): QueryResult {
    if (this.mode === "single") {
      if (rows.length !== 1) {
        return {
          data: null,
          error: { message: "Expected single row", code: "PGRST116" },
        };
      }
      return { data: rows[0], error: null, count };
    }
    if (this.mode === "maybeSingle") {
      return { data: rows[0] ?? null, error: null, count };
    }
    return { data: rows, error: null, count };
  }

  then<TResult1 = QueryResult, TResult2 = never>(
    onfulfilled?: ((value: QueryResult) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

export function createLocalPgClient(): SupabaseClient {
  const client = {
    from(table: string) {
      return new LocalQueryBuilder(table);
    },
    async rpc(fnName: string, args: Record<string, unknown> = {}): Promise<QueryResult> {
      try {
        const db = await getPgliteInstance();
        const fn = `public.${sanitizeIdent(fnName)}`;
        const entries = Object.entries(args);
        const params: unknown[] = [];
        const namedArgs = entries.map(([k, v]) => {
          params.push(serializeParam(v));
          return `${sanitizeIdent(k)} => $${params.length}`;
        });
        const sql = `select ${fn}(${namedArgs.join(", ")}) as res`;
        const res = await db.query<{ res: unknown }>(sql, params);
        return { data: res.rows[0]?.res ?? null, error: null };
      } catch (err) {
        const pgErr = err as { message?: string; code?: string };
        return {
          data: null,
          error: {
            message: pgErr.message || "Local PostgreSQL RPC error",
            code: pgErr.code,
          },
        };
      }
    },
  };

  return client as unknown as SupabaseClient;
}

