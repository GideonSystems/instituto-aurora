/* eslint-disable @typescript-eslint/no-explicit-any -- camada fina sobre o pg: linhas sem tipos gerados */
import "server-only";
import { Pool, types } from "pg";

/**
 * Banco: Postgres próprio (DATABASE_URL). Esta camada expõe a mesma interface de consulta usada em todo o
 * servidor (from/select/insert/update/upsert/delete + filtros), mas gera SQL parametrizado e roda direto no pg.
 * O servidor conecta como dono das tabelas; a checagem de permissão é feita nas rotas (getCtx/enrollmentAccess).
 */
types.setTypeParser(20, (v) => Number(v)); // int8
types.setTypeParser(1700, (v) => Number(v)); // numeric
types.setTypeParser(1114, (v) => v.replace(" ", "T")); // timestamp sem fuso: horário de Brasília, como veio
types.setTypeParser(1184, (v) => new Date(v).toISOString()); // timestamptz

const g = globalThis as unknown as { __pool?: Pool; __cols?: Map<string, string> };
function pool() {
  if (!g.__pool) {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL ausente (configure no .env).");
    // Pool compartilhado: até 10 conexões reaproveitadas. Ninguém fica preso: 5s para conseguir conexão,
    // 15s no máximo por consulta (o Postgres cancela a consulta lenta em vez de travar o site).
    g.__pool = new Pool({
      connectionString: process.env.DATABASE_URL, max: 10, idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000, statement_timeout: 15000, query_timeout: 16000,
      application_name: "aurora-web",
    });
  }
  return g.__pool;
}

/** tipo de cada coluna (jsonb precisa de JSON.stringify; arrays e objetos comuns o pg trata sozinho) */
async function colTypes() {
  if (!g.__cols) {
    const r = await pool().query("select table_name, column_name, data_type from information_schema.columns where table_schema = 'public'");
    g.__cols = new Map(r.rows.map((x) => [`${x.table_name}.${x.column_name}`, x.data_type as string]));
  }
  return g.__cols;
}

const ID = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const q = (id: string) => {
  if (!ID.test(id)) throw new Error(`identificador inválido: ${id}`);
  return `"${id}"`;
};

interface DbError { message: string; code?: string }
type Row = Record<string, any>;
/** linhas (array) ou uma linha (single/maybeSingle): o tipo serve aos dois usos */
type Data = Row[] & Row;
interface Result { data: Data | null; error: DbError | null; count?: number | null }

function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0, cur = "";
  for (const ch of s) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) { out.push(cur); cur = ""; } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

class Query implements PromiseLike<Result> {
  private op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  private cols = "*";
  private rows: any[] = [];
  private patch: Record<string, any> = {};
  private where: string[] = [];
  private params: any[] = [];
  private orderBy: string[] = [];
  private lim?: number;
  private mode: "many" | "single" | "maybe" = "many";
  private conflict?: string;
  private ignoreDup = false;
  private returning = false;
  private head = false;
  private wantCount = false;

  constructor(private table: string) { q(table); }

  /* ——— operações ——— */
  select(cols = "*", opts?: { count?: string; head?: boolean }) {
    if (this.op === "select") this.cols = cols;
    else { this.returning = true; this.cols = cols; }
    if (opts?.count) this.wantCount = true;
    if (opts?.head) this.head = true;
    return this;
  }
  insert(rows: any) { this.op = "insert"; this.rows = Array.isArray(rows) ? rows : [rows]; return this; }
  upsert(rows: any, opts?: { onConflict?: string; ignoreDuplicates?: boolean }) {
    this.op = "upsert"; this.rows = Array.isArray(rows) ? rows : [rows];
    this.conflict = opts?.onConflict; this.ignoreDup = !!opts?.ignoreDuplicates; return this;
  }
  update(patch: Record<string, any>) { this.op = "update"; this.patch = patch; return this; }
  delete() { this.op = "delete"; return this; }

  /* ——— filtros ——— */
  private add(col: string, sql: (p: string) => string, val?: any) {
    if (val !== undefined) this.params.push(val);
    this.where.push(sql(`$${this.params.length}`).replace("{c}", q(col)));
    return this;
  }
  eq(c: string, v: any) { return this.add(c, (p) => `{c} = ${p}`, v); }
  neq(c: string, v: any) { return this.add(c, (p) => `{c} <> ${p}`, v); }
  gte(c: string, v: any) { return this.add(c, (p) => `{c} >= ${p}`, v); }
  lte(c: string, v: any) { return this.add(c, (p) => `{c} <= ${p}`, v); }
  gt(c: string, v: any) { return this.add(c, (p) => `{c} > ${p}`, v); }
  lt(c: string, v: any) { return this.add(c, (p) => `{c} < ${p}`, v); }
  ilike(c: string, v: string) { return this.add(c, (p) => `{c} ilike ${p}`, v); }
  is(c: string, v: null | boolean) {
    this.where.push(`${q(c)} is ${v === null ? "null" : v ? "true" : "false"}`);
    return this;
  }
  in(c: string, list: any[]) {
    if (!list.length) { this.where.push("false"); return this; }
    return this.add(c, (p) => `{c} = any(${p})`, list);
  }
  not(c: string, op: string, v: any) {
    if (op === "in") return this.add(c, (p) => `not ({c} = any(${p}))`, String(v).replace(/^\(|\)$/g, "").split(",").filter(Boolean));
    if (op === "is") { this.where.push(`${q(c)} is not null`); return this; }
    return this.add(c, (p) => `{c} <> ${p}`, v);
  }
  or(expr: string) {
    const parts = splitTop(expr).map((part) => {
      const [col, op, ...rest] = part.split(".");
      const val = rest.join(".");
      if (op === "eq") { this.params.push(val); return `${q(col)} = $${this.params.length}`; }
      if (op === "in") { this.params.push(val.replace(/^\(|\)$/g, "").split(",").filter(Boolean)); return `${q(col)} = any($${this.params.length})`; }
      if (op === "ilike") { this.params.push(val); return `${q(col)} ilike $${this.params.length}`; }
      throw new Error(`filtro or não suportado: ${op}`);
    });
    this.where.push(`(${parts.join(" or ")})`);
    return this;
  }
  order(c: string, opts?: { ascending?: boolean }) { this.orderBy.push(`${q(c)} ${opts?.ascending === false ? "desc" : "asc"}`); return this; }
  limit(n: number) { this.lim = n; return this; }
  single() { this.mode = "single"; return this; }
  maybeSingle() { this.mode = "maybe"; return this; }

  /* ——— execução ——— */
  private whereSql() { return this.where.length ? ` where ${this.where.join(" and ")}` : ""; }
  private colList() { return this.cols.trim() === "*" ? "*" : this.cols.split(",").map((c) => q(c.trim())).join(", "); }

  private async run(): Promise<Result> {
    const types = await colTypes();
    const val = (col: string, v: any) => (v !== null && typeof v === "object" && !(v instanceof Date) && !Buffer.isBuffer(v) && types.get(`${this.table}.${col}`) === "jsonb" ? JSON.stringify(v) : Array.isArray(v) && types.get(`${this.table}.${col}`) === "jsonb" ? JSON.stringify(v) : v);
    const t = q(this.table);
    let sql = "";
    if (this.op === "select") {
      if (this.head) sql = `select count(*)::int as n from ${t}${this.whereSql()}`;
      else sql = `select ${this.colList()} from ${t}${this.whereSql()}${this.orderBy.length ? ` order by ${this.orderBy.join(", ")}` : ""}${this.lim ? ` limit ${Math.floor(this.lim)}` : ""}`;
    } else if (this.op === "insert" || this.op === "upsert") {
      if (!this.rows.length) return { data: [] as unknown as Data, error: null };
      const keys = [...new Set(this.rows.flatMap((r) => Object.keys(r)))];
      const vals: string[] = [];
      for (const r of this.rows) {
        vals.push(`(${keys.map((k) => {
          if (r[k] === undefined) return "default";
          this.params.push(val(k, r[k]));
          return `$${this.params.length}`;
        }).join(", ")})`);
      }
      sql = `insert into ${t} (${keys.map(q).join(", ")}) values ${vals.join(", ")}`;
      if (this.op === "upsert") {
        const target = this.conflict ?? "id";
        const tgt = target.split(",").map((c) => q(c.trim())).join(", ");
        const set = keys.filter((k) => !target.split(",").map((c) => c.trim()).includes(k));
        sql += this.ignoreDup || !set.length ? ` on conflict (${tgt}) do nothing` : ` on conflict (${tgt}) do update set ${set.map((k) => `${q(k)} = excluded.${q(k)}`).join(", ")}`;
      }
      if (this.returning) sql += ` returning ${this.colList()}`;
    } else if (this.op === "update") {
      const keys = Object.keys(this.patch).filter((k) => this.patch[k] !== undefined);
      if (!keys.length) return { data: [] as unknown as Data, error: null };
      const sets = keys.map((k) => { this.params.push(val(k, this.patch[k])); return `${q(k)} = $${this.params.length}`; });
      sql = `update ${t} set ${sets.join(", ")}${this.whereSql()}`;
      if (this.returning) sql += ` returning ${this.colList()}`;
    } else {
      sql = `delete from ${t}${this.whereSql()}`;
      if (this.returning) sql += ` returning ${this.colList()}`;
    }

    const r = await pool().query(sql, this.params);
    if (this.op === "select" && this.head) return { data: null, error: null, count: r.rows[0].n };
    const rows = r.rows.map((row: any) => {
      for (const k of Object.keys(row)) if (Buffer.isBuffer(row[k])) row[k] = "\\x" + row[k].toString("hex");
      return row;
    });
    if (this.mode === "many") return { data: rows as unknown as Data, error: null, count: this.wantCount ? rows.length : null };
    if (rows.length > 1) return { data: null, error: { message: "Mais de uma linha encontrada.", code: "PGRST116" } };
    if (rows.length === 0) return this.mode === "maybe" ? { data: null, error: null } : { data: null, error: { message: "Nenhuma linha encontrada.", code: "PGRST116" } };
    return { data: rows[0] as Data, error: null };
  }

  then<A = Result, B = never>(ok?: ((v: Result) => A | PromiseLike<A>) | null, no?: ((e: any) => B | PromiseLike<B>) | null) {
    return this.run()
      .catch((e: any): Result => ({ data: null, error: { message: String(e?.message ?? e), code: e?.code } }))
      .then(ok, no);
  }
}

export const db = () => ({ from: (table: string) => new Query(table) });
export type Db = ReturnType<typeof db>;
export const pgPool = pool;
