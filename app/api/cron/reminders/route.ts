import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { sendMail } from "@/lib/server/mail";

/** Lembrete por e-mail dos encontros de amanhã (horário de Brasília). Chamado pelo cron da Vercel, 1x por dia. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const db = supabaseAdmin();
  const br = new Date(Date.now() - 3 * 3600_000 + 24 * 3600_000); // amanhã em Brasília (UTC-3)
  const day = br.toISOString().slice(0, 10);
  const { data: list } = await db
    .from("appointments").select("id, session_no, starts_at, meet_url, enrollment_id")
    .eq("status", "confirmado").is("reminder_sent_at", null).gte("starts_at", `${day}T00:00:00`).lte("starts_at", `${day}T23:59:59`);
  let sent = 0;
  for (const a of list ?? []) {
    const { data: e } = await db.from("enrollments").select("client_email, partner_email").eq("id", a.enrollment_id).single();
    if (!e) continue;
    const when = String(a.starts_at).replace(" ", "T").slice(11, 16).replace(":00", "h").replace(":", "h");
    const body = `Lembrete: seu encontro ${a.session_no} é amanhã, às ${when}.${a.meet_url ? ` Link do Meet: ${a.meet_url}` : ""}\nPrecisa remarcar? Você pode fazer isso na sua jornada até 24 horas antes.`;
    for (const to of [e.client_email, e.partner_email].filter(Boolean) as string[]) await sendMail(db, to, `Lembrete: encontro ${a.session_no} amanhã`, body);
    await db.from("appointments").update({ reminder_sent_at: new Date().toISOString() }).eq("id", a.id);
    sent++;
  }
  return NextResponse.json({ ok: true, day, sent });
}
