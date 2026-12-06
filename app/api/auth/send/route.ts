import { NextResponse } from "next/server";
import { randomInt } from "node:crypto";
import { db } from "@/lib/server/db";
import { sendMail } from "@/lib/server/mail";
import { hashCode } from "@/lib/server/session";
import { sendText, whatsappEnabled } from "@/lib/server/whatsapp";
import { validEmail } from "@/lib/format";
import { BOT_MSG, clientIp, turnstileOk } from "@/lib/server/security";

/** Envia o código de login por e-mail. Resposta sempre igual, exista a conta ou não. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { email?: string; captcha?: string } | null;
  const email = String(b?.email ?? "").trim().toLowerCase();
  if (!validEmail(email)) return NextResponse.json({ error: "E-mail inválido." }, { status: 400 });
  if (!(await turnstileOk(b?.captcha, clientIp(req)))) return NextResponse.json({ error: BOT_MSG }, { status: 403 });
  const d = db();
  const { data: prev } = await d.from("auth_codes").select("sent_at").eq("email", email).maybeSingle();
  if (prev && Date.now() - new Date(prev.sent_at).getTime() < 30_000)
    return NextResponse.json({ error: "Aguarde alguns segundos antes de pedir outro código." }, { status: 429 });
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await d.from("auth_codes").upsert(
    { email, code_hash: hashCode(email, code), expires_at: new Date(Date.now() + 10 * 60_000).toISOString(), attempts: 0, sent_at: new Date().toISOString() },
    { onConflict: "email" },
  );
  await sendMail(d, email, "Seu código de acesso", `Seu código para entrar no Instituto Aurora é ${code}.\nEle vale por 10 minutos. Se não foi você, ignore este e-mail.`);
  if (!process.env.RESEND_API_KEY && process.env.ALLOW_CONSOLE_CODES === "1") console.log(`[login] código para ${email}: ${code}`);
  // Também pelo WhatsApp cadastrado na matrícula (chega mais rápido que o e-mail)
  if (whatsappEnabled()) {
    const { data: en } = await d.from("enrollments").select("phone").eq("client_email", email).not("phone", "is", null).order("created_at", { ascending: false }).limit(1);
    const phone = en?.[0]?.phone;
    if (phone) await sendText(d, phone, `Seu código de acesso ao Instituto Aurora é *${code}*. Vale por 10 minutos. Se não foi você, ignore.`, "codigo_login");
  }
  return NextResponse.json({ ok: true });
}
