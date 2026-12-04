import { NextResponse } from "next/server";
import { enrollmentAccess, getCtx } from "@/lib/server/ctx";
import { hasRisk } from "@/lib/format";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Canal de dúvidas: cada pessoa (cliente ou parceiro) tem uma conversa privada com a psicanalista da matrícula. */
export async function POST(req: Request) {
  const ctx = await getCtx();
  if (!ctx) return bad("Faça login para continuar.", 401);
  const b = (await req.json().catch(() => null)) as { enrollmentId?: string; body?: string; memberEmail?: string } | null;
  const body = (b?.body ?? "").trim().slice(0, 4000);
  if (!b?.enrollmentId || !body) return bad("Escreva a sua mensagem.");
  const acc = await enrollmentAccess(ctx, b.enrollmentId);
  if (!acc) return bad("Matrícula não encontrada.", 404);
  const { db } = ctx;
  const e = acc.e;

  let memberId: string;
  let role: "cliente" | "terapeuta";
  if (acc.isMember) {
    memberId = ctx.userId;
    role = "cliente";
  } else if (acc.isTherapist) {
    const { data: prof } = await db.from("profiles").select("id").ilike("email", String(b.memberEmail ?? "")).maybeSingle();
    if (!prof || ![e.client_id, e.partner_id].includes(prof.id)) return bad("Escolha a pessoa que vai receber a resposta.");
    memberId = prof.id;
    role = "terapeuta";
  } else return bad("A administração só acompanha as conversas.", 403);

  const risk = role === "cliente" && hasRisk(body);
  const { data: m, error } = await db.from("messages").insert({ enrollment_id: e.id, member_id: memberId, author_id: ctx.userId, author_role: role, body, risk }).select("id").single();
  if (error || !m) return bad("Não foi possível enviar. Tente de novo.", 500);
  if (risk) await db.from("risk_alerts").insert({ enrollment_id: e.id, message_id: m.id });

  // Aviso por e-mail ao outro lado (fica no registro até o envio real de e-mails ser ligado).
  if (role === "cliente") {
    const { data: t } = await db.from("therapists").select("email").eq("id", e.therapist_id).single();
    if (t) await db.from("email_log").insert({ to_email: t.email, subject: `Nova dúvida de ${ctx.name}`, body: "Há uma nova mensagem no canal de dúvidas da plataforma." });
  } else {
    const { data: p } = await db.from("profiles").select("email").eq("id", memberId).single();
    if (p) await db.from("email_log").insert({ to_email: p.email, subject: "Sua psicanalista respondeu", body: "Entre na sua jornada para ler a resposta." });
  }
  return NextResponse.json({ ok: true, risk });
}
