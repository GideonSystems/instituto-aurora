import { NextResponse } from "next/server";
import { db as getDb, pgPool } from "@/lib/server/db";
import { deliverMail, sendMail } from "@/lib/server/mail";

/** Lembrete por e-mail dos encontros de amanhã (horário de Brasília). Chamado pelo cron do servidor (ver deploy/crontab). */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const db = getDb();
  const br = new Date(Date.now() - 3 * 3600_000 + 24 * 3600_000); // amanhã em Brasília (UTC-3)
  const day = br.toISOString().slice(0, 10);
  const { data: list } = await db
    .from("appointments").select("id, session_no, starts_at, meet_url, enrollment_id")
    .eq("status", "confirmado").is("reminder_sent_at", null).gte("starts_at", `${day}T00:00:00`).lte("starts_at", `${day}T23:59:59`);
  const done: string[] = [];
  // Uma consulta só para todas as matrículas do dia (em vez de uma por encontro).
  const enrIds = [...new Set((list ?? []).map((a) => a.enrollment_id))];
  const { data: enrs } = await db.from("enrollments").select("id, client_email, partner_email").in("id", enrIds);
  const byId = new Map((enrs ?? []).map((e) => [e.id, e]));
  for (const a of list ?? []) {
    const e = byId.get(a.enrollment_id);
    if (!e) continue;
    const when = String(a.starts_at).replace(" ", "T").slice(11, 16).replace(":00", "h").replace(":", "h");
    const body = `Lembrete: seu encontro ${a.session_no} é amanhã, às ${when}.${a.meet_url ? ` Link do Meet: ${a.meet_url}` : ""}\nPrecisa remarcar? Você pode fazer isso na sua jornada até 24 horas antes.`;
    for (const to of [e.client_email, e.partner_email].filter(Boolean) as string[]) await sendMail(db, to, `Lembrete: encontro ${a.session_no} amanhã`, body);
    done.push(a.id);
  }
  // Marca todos os lembretes enviados numa escrita só (em vez de uma por encontro).
  if (done.length) await db.from("appointments").update({ reminder_sent_at: new Date().toISOString() }).in("id", done);
  const sent = done.length;
  return NextResponse.json({ ok: true, day, sent, ...(await closeAbandoned(db)), ...(await retryMail(db)) });
}

/**
 * Fecha checkouts abandonados, para não poluírem o painel:
 * - cartão que nunca chegou ao Mercado Pago (sem assinatura criada) há mais de 24 h;
 * - Pix vencido há mais de 1 h.
 * Nada foi cobrado em nenhum dos dois casos.
 */
async function closeAbandoned(db: ReturnType<typeof getDb>) {
  const dayAgo = new Date(Date.now() - 24 * 3600_000).toISOString();
  const hourAgo = new Date(Date.now() - 3600_000).toISOString();
  const [card, pix] = await Promise.all([
    db.from("payments").update({ status: "expirado" }).eq("status", "pendente").eq("method", "cartao").is("external_id", null).lt("created_at", dayAgo).select("enrollment_id"),
    db.from("payments").update({ status: "expirado" }).eq("status", "pendente").eq("method", "pix").lt("expires_at", hourAgo).select("enrollment_id"),
  ]);
  const ids = [...(card.data ?? []), ...(pix.data ?? [])].map((r) => r.enrollment_id);
  if (ids.length) await db.from("enrollments").update({ status: "cancelada" }).in("id", ids).eq("status", "aguardando_pagamento");
  return { abandonados: ids.length };
}

/** Nova tentativa dos e-mails que falharam nos últimos 2 dias (até 3 tentativas cada). */
async function retryMail(db: ReturnType<typeof getDb>) {
  const since = new Date(Date.now() - 2 * 864e5).toISOString();
  const { data } = await db.from("email_log").select("id, to_email, subject, body, attempts")
    .is("sent_at", null).not("error", "is", null).lt("attempts", 3).gte("created_at", since).limit(50);
  let reenviados = 0;
  for (const m of (data ?? []) as { id: string; to_email: string; subject: string; body: string; attempts: number }[]) {
    if (await deliverMail(db as never, m)) reenviados++;
  }
  // Medições de velocidade: guarda só os últimos 30 dias.
  await pgPool().query("delete from public.web_vitals where created_at < now() - interval '30 days'").catch(() => null);
  return { reenviados };
}
