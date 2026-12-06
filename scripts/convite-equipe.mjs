// Convida alguém da equipe: cria a conta (se ainda não existe) e manda por e-mail o link para a pessoa criar a própria senha.
// A senha nunca passa por aqui. Para virar administração, o e-mail precisa estar em ADMIN_EMAILS no .env.
// Uso (no servidor, em /opt/aurora):  node scripts/convite-equipe.mjs email@centralaurora.com.br "Paula" [horas]
import { createHash, randomBytes, randomUUID } from "node:crypto";
import pg from "pg";
import nextEnv from "@next/env";
import { emailHtml, LOGO_ATTACHMENT } from "../lib/email-template.mjs";
nextEnv.loadEnvConfig(process.cwd());

const email = String(process.argv[2] ?? "").trim().toLowerCase();
const first = String(process.argv[3] ?? "").trim();
const hours = Number(process.argv[4] ?? 72);
const site = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { console.error('Uso: node scripts/convite-equipe.mjs email "Nome" [horas]'); process.exit(1); }

const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
let uid = (await c.query("select id from auth.users where lower(email) = $1", [email])).rows[0]?.id;
if (!uid) {
  uid = randomUUID();
  await c.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [uid, email, JSON.stringify(first ? { name: first } : {})]);
  console.log("conta criada:", email);
} else console.log("conta já existia:", email);

const t = randomBytes(24).toString("base64url");
await c.query("insert into public.password_tokens (token_hash, user_id, expires_at) values ($1, $2, now() + make_interval(hours => $3))", [createHash("sha256").update(`pwtoken:${t}`).digest("hex"), uid, hours]);
const link = `${site}/entrar/senha#t=${t}`;

const admins = (process.env.ADMIN_EMAILS ?? "").split(",").map((x) => x.trim().toLowerCase());
const isAdmin = admins.includes(email);
const th = (await c.query("select id from public.therapists where lower(email) = $1", [email])).rows[0];
const papel = th && isAdmin ? "de psicanalista e de administração" : th ? "de psicanalista" : isAdmin ? "de administração" : "";
const subject = "Sua conta no Instituto Aurora está pronta";
const body = [
  `Olá${first ? `, ${first}` : ""}.`,
  `Sua conta ${papel} no Instituto Aurora está pronta. Pelo botão abaixo você cria a sua senha. O link vale por ${hours} horas e só pode ser usado uma vez.`,
  [th && `Sua agenda e as fichas dos pacientes ficam em ${site}/terapeuta.`, isAdmin && `O painel de gestão fica em ${site}/admin.`].filter(Boolean).join(" "),
  link,
].filter(Boolean).join("\n\n");

const log = (await c.query("insert into public.email_log (to_email, subject, body) values ($1, $2, $3) returning id", [email, subject, body.replace(link, `${site}/entrar/senha#t=…`)])).rows[0].id;
if (!process.env.RESEND_API_KEY) {
  console.log("Sem RESEND_API_KEY: e-mail não enviado. Link:\n" + link);
} else {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": `mail-${log}` },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM || "Instituto Aurora <onboarding@resend.dev>",
      to: [email], subject, html: emailHtml({ subject, body, site }), text: body, attachments: [LOGO_ATTACHMENT],
      reply_to: process.env.EMAIL_REPLY_TO || undefined,
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (r.ok) {
    await c.query("update public.email_log set sent_at = now(), attempts = 1 where id = $1", [log]);
    console.log(`convite enviado para ${email} (id ${j.id}). O link não é mostrado aqui; ele está só no e-mail.`);
  } else {
    await c.query("update public.email_log set error = $2, attempts = 1 where id = $1", [log, `${r.status} ${JSON.stringify(j).slice(0, 200)}`]);
    console.log(`falha ao enviar (${r.status}). Link para entregar por outro meio:\n${link}`);
  }
}
await c.end();
