// Copia usuários e dados do Supabase antigo para o Postgres novo (rode DEPOIS de scripts/migrate.mjs).
// Uso: SOURCE_DATABASE_URL=postgres://...supabase... DATABASE_URL=postgres://...vps... node scripts/import-from-supabase.mjs
import pg from "pg";

const src = new pg.Client({ connectionString: process.env.SOURCE_DATABASE_URL, ssl: { rejectUnauthorized: false } });
const dst = new pg.Client({ connectionString: process.env.DATABASE_URL });
await src.connect(); await dst.connect();

const tables = (await dst.query(
  "select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE' and table_name not in ('schema_migrations','auth_codes')",
)).rows.map((r) => r.table_name);

await dst.query("begin");
await dst.query("set local session_replication_role = replica"); // não dispara gatilhos nem confere FK durante a cópia
await dst.query("truncate auth.users cascade");
for (const t of tables) await dst.query(`truncate public."${t}" cascade`);

async function copy(label, selectSql, insertSql) {
  const rows = (await src.query(selectSql)).rows;
  for (let i = 0; i < rows.length; i += 300) await dst.query(insertSql, [JSON.stringify(rows.slice(i, i + 300).map((r) => r.j))]);
  console.log(label, rows.length);
}
await copy("auth.users", "select jsonb_build_object('id', id, 'email', email, 'created_at', created_at) as j from auth.users",
  "insert into auth.users (id, email, created_at) select id, email, created_at from jsonb_populate_recordset(null::auth.users, $1::jsonb)");
for (const t of tables) {
  const ok = (await src.query("select to_regclass($1) as r", [`public.${t}`])).rows[0].r;
  if (!ok) { console.log(t, "(não existe na origem)"); continue; }
  await copy(t, `select to_jsonb(x) as j from public."${t}" x`, `insert into public."${t}" select * from jsonb_populate_recordset(null::public."${t}", $1::jsonb)`);
}
await dst.query("commit");
console.log("pronto");
await src.end(); await dst.end();
