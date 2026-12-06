import "server-only";
import { after } from "next/server";
import type { Admin } from "./ctx";
import { emailHtml, LOGO_ATTACHMENT } from "../email-template.mjs";

const SITE = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
/** Texto simples vira o e-mail com a marca do Instituto (modelo em lib/email-template.mjs). */
const html = (subject: string, body: string) => emailHtml({ subject, body, site: SITE });

/**
 * Fila de e-mails: registra em email_log (rápido) e envia pelo Resend depois que a resposta já saiu,
 * então quem clicou não espera o provedor de e-mail. Se o envio falhar, o motivo fica em email_log.error
 * e a rotina diária tenta de novo (até 3 tentativas). Sem RESEND_API_KEY, só registra.
 */
export async function sendMail(db: Admin, to: string, subject: string, body: string) {
  const { data: row } = await db.from("email_log").insert({ to_email: to, subject, body }).select("id").single();
  if (!process.env.RESEND_API_KEY || !row) return;
  const job = () => deliverMail(db, { id: row.id as string, to_email: to, subject, body, attempts: 0 });
  try {
    after(job);
  } catch {
    await job(); // fora de uma requisição (scripts): envia na hora
  }
}

/** Envia um e-mail já registrado. Usado pela fila e pela nova tentativa da rotina diária. */
export async function deliverMail(db: Admin, m: { id: string; to_email: string; subject: string; body: string; attempts: number }) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return false;
  const attempts = (m.attempts ?? 0) + 1;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": `mail-${m.id}` },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM || "Instituto Aurora <onboarding@resend.dev>",
        to: [m.to_email], subject: m.subject, html: html(m.subject, m.body), text: m.body, attachments: [LOGO_ATTACHMENT],
        reply_to: process.env.EMAIL_REPLY_TO || undefined,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      await db.from("email_log").update({ sent_at: new Date().toISOString(), error: null, attempts }).eq("id", m.id);
      return true;
    }
    await db.from("email_log").update({ error: `${res.status} ${(await res.text()).slice(0, 200)}`, attempts }).eq("id", m.id);
  } catch (e) {
    await db.from("email_log").update({ error: e instanceof Error ? e.message : "falha no envio", attempts }).eq("id", m.id).then(() => null, () => null);
  }
  return false;
}
