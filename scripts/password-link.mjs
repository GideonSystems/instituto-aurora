// Gera um link de uso único para a pessoa criar (ou trocar) a própria senha. A senha nunca passa por aqui.
// Uso: node scripts/password-link.mjs email@exemplo.com [https://site] [horas]
// Se a conta ainda não existe, cria (o gatilho do banco cria o perfil). Admins: inclua o e-mail em ADMIN_EMAILS.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import pg from "pg";
import nextEnv from "@next/env";
nextEnv.loadEnvConfig(process.cwd());

const email = String(process.argv[2] ?? "").trim().toLowerCase();
const site = (process.argv[3] || process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
const hours = Number(process.argv[4] ?? 72);
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { console.error("Uso: node scripts/password-link.mjs email [site] [horas]"); process.exit(1); }

const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
let uid = (await c.query("select id from auth.users where lower(email) = $1", [email])).rows[0]?.id;
if (!uid) {
  uid = randomUUID();
  await c.query("insert into auth.users (id, email) values ($1, $2)", [uid, email]);
  console.log("conta criada para", email);
}
const t = randomBytes(24).toString("base64url");
const hash = createHash("sha256").update(`pwtoken:${t}`).digest("hex");
await c.query("insert into public.password_tokens (token_hash, user_id, expires_at) values ($1, $2, now() + make_interval(hours => $3))", [hash, uid, hours]);
await c.end();
console.log(`Link (vale ${hours}h, uso único):\n${site}/entrar/senha#t=${t}`);
