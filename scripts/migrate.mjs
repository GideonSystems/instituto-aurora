// Aplica db/bootstrap.sql e supabase/migrations/*.sql no DATABASE_URL, uma vez cada. Uso: node scripts/migrate.mjs
import { readFileSync, readdirSync } from "node:fs";
import pg from "pg";
import nextEnv from "@next/env";
nextEnv.loadEnvConfig(process.cwd());

const url = process.env.DATABASE_URL;
if (!url) { console.error("DATABASE_URL ausente"); process.exit(1); }
const c = new pg.Client({ connectionString: url });
await c.connect();
await c.query(readFileSync("db/bootstrap.sql", "utf8"));
await c.query("create table if not exists public.schema_migrations (name text primary key, applied_at timestamptz default now())");
const done = new Set((await c.query("select name from public.schema_migrations")).rows.map((r) => r.name));
for (const f of readdirSync("supabase/migrations").filter((x) => x.endsWith(".sql")).sort()) {
  if (done.has(f)) continue;
  console.log("aplicando", f);
  try {
    await c.query("begin");
    await c.query(readFileSync(`supabase/migrations/${f}`, "utf8"));
    await c.query("insert into public.schema_migrations (name) values ($1)", [f]);
    await c.query("commit");
  } catch (e) { await c.query("rollback"); console.error("falhou:", f, e.message); process.exit(1); }
}
console.log("banco em dia");
await c.end();
