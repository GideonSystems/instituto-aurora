import "server-only";
import type { Admin } from "./ctx";

const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://instituto-aurora-two.vercel.app";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Texto simples + link do Meet viram um e-mail com a marca do Instituto. */
function html(subject: string, body: string) {
  const paras = esc(body).split("\n").map((p) => `<p style="margin:0 0 14px">${p.replace(/(https?:\/\/[^\s]+)/g, '<a href="$1" style="color:#0A2E25">$1</a>')}</p>`).join("");
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#F8F6F0;font-family:Montserrat,Arial,sans-serif;color:#1d2a26">
<div style="max-width:560px;margin:0 auto;padding:32px 20px">
<div style="background:#0A2E25;color:#F8F6F0;padding:22px 28px;border-radius:20px 20px 0 0"><span style="font-family:Georgia,serif;font-size:24px;letter-spacing:.5px">Instituto Aurora</span><br><span style="color:#D4AF37;font-family:Georgia,serif;font-style:italic">Desperte uma nova versão de si.</span></div>
<div style="background:#fff;padding:28px;border:1px solid #e6e1d3;border-top:0;border-radius:0 0 20px 20px">
<h1 style="font-family:Georgia,serif;font-weight:500;font-size:26px;color:#0A2E25;margin:0 0 18px">${esc(subject)}</h1>${paras}
<p style="margin:24px 0 0"><a href="${SITE}/jornada" style="background:#D4AF37;color:#0A2E25;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:999px;display:inline-block">Abrir minha jornada</a></p>
</div>
<p style="font-size:12px;color:#6b746f;margin:18px 6px 0">Em crise ou risco imediato, ligue para o CVV: 188 (24 horas, gratuito). Você recebeu este e-mail porque tem uma conta no Instituto Aurora. Tratamos seus dados conforme a LGPD: ${SITE}/privacidade</p>
</div></body></html>`;
}

/**
 * Registra o e-mail no banco e envia pelo Resend. Falha no envio nunca derruba a ação do usuário:
 * o motivo fica gravado em email_log.error. Sem RESEND_API_KEY, só registra.
 */
export async function sendMail(db: Admin, to: string, subject: string, body: string) {
  const { data: row } = await db.from("email_log").insert({ to_email: to, subject, body }).select("id").single();
  const key = process.env.RESEND_API_KEY;
  if (!key || !row) return;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM || "Instituto Aurora <onboarding@resend.dev>",
        to: [to], subject, html: html(subject, body), text: body,
        reply_to: process.env.EMAIL_REPLY_TO || undefined,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) await db.from("email_log").update({ sent_at: new Date().toISOString() }).eq("id", row.id);
    else await db.from("email_log").update({ error: `${res.status} ${(await res.text()).slice(0, 200)}` }).eq("id", row.id);
  } catch (e) {
    await db.from("email_log").update({ error: e instanceof Error ? e.message : "falha no envio" }).eq("id", row.id);
  }
}
