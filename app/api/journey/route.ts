/* eslint-disable @typescript-eslint/no-explicit-any -- linhas do Supabase sem tipos gerados; validadas campo a campo */
import { NextResponse } from "next/server";
import { encryptNote, enrollmentAccess, getCtx } from "@/lib/server/ctx";
import { hasRisk, validEmail } from "@/lib/format";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  const ctx = await getCtx();
  if (!ctx) return bad("Faça login para continuar.", 401);
  const b = (await req.json().catch(() => null)) as Record<string, any> | null;
  if (!b?.op) return bad("Requisição inválida.");
  const { db } = ctx;
  const audit = (action: string, detail: string) => db.from("audit_log").insert({ actor: ctx.name, action, detail });

  if (b.op === "checkin") {
    const acc = await enrollmentAccess(ctx, String(b.enrollmentId));
    if (!acc?.isMember) return bad("Matrícula não encontrada.", 404);
    const mood = Number(b.mood);
    if (!(mood >= 1 && mood <= 5)) return bad("Escolha como foi a sua semana.");
    const text = String(b.text ?? "").slice(0, 4000);
    const taskAnswer = String(b.taskAnswer ?? "").slice(0, 4000);
    const risk = hasRisk(`${text} ${taskAnswer}`);
    const { data: c, error } = await db.from("checkins").insert({
      enrollment_id: acc.e.id, author_id: ctx.userId, session_no: Number(b.sessionNo) || 1, mood, text, task_answer: taskAnswer, risk,
    }).select("id").single();
    if (error || !c) return bad("Não foi possível salvar o check-in.", 500);
    if (risk) await db.from("risk_alerts").insert({ enrollment_id: acc.e.id, checkin_id: c.id });
    return NextResponse.json({ ok: true, risk });
  }

  if (b.op === "invite") {
    const acc = await enrollmentAccess(ctx, String(b.enrollmentId));
    if (!acc?.isMember || acc.e.client_id !== ctx.userId) return bad("Só quem comprou pode convidar.", 403);
    if (acc.e.partner_email) return bad("O convite já foi enviado.", 409);
    const email = String(b.email ?? "").trim().toLowerCase();
    const name = String(b.name ?? "").trim();
    if (!name || !validEmail(email)) return bad("Informe o nome e um e-mail válido.");
    const { data: prof } = await db.from("profiles").select("id").ilike("email", email).maybeSingle();
    await db.from("enrollments").update({ partner_name: name, partner_email: email, partner_status: prof ? "ativo" : "convidado", partner_id: prof?.id ?? null }).eq("id", acc.e.id);
    await db.from("email_log").insert({ to_email: email, subject: `${acc.e.client_name} convidou você para a jornada`, body: "Entre com este e-mail em institutoaurora para acompanhar os encontros e receber o link do Meet." });
    await audit("convite_parceiro", `${acc.e.id}`);
    return NextResponse.json({ ok: true });
  }

  if (b.op === "note") {
    const acc = await enrollmentAccess(ctx, String(b.enrollmentId));
    if (!acc || !(acc.isTherapist || acc.isAdmin)) return bad("Sem permissão.", 403);
    const text = String(b.text ?? "").trim().slice(0, 8000);
    if (!text) return bad("Escreva a nota.");
    const { error } = await db.from("clinical_notes").insert({ enrollment_id: acc.e.id, author_id: ctx.userId, session_no: Number(b.sessionNo) || 1, body_encrypted: encryptNote(text) });
    if (error) return bad("Não foi possível salvar a nota.", 500);
    return NextResponse.json({ ok: true });
  }

  if (b.op === "alert") {
    const { data: a } = await db.from("risk_alerts").select("id, enrollment_id").eq("id", String(b.id)).maybeSingle();
    if (!a) return bad("Alerta não encontrado.", 404);
    const acc = await enrollmentAccess(ctx, a.enrollment_id);
    if (!acc || !(acc.isTherapist || acc.isAdmin)) return bad("Sem permissão.", 403);
    await db.from("risk_alerts").update({ handled: true }).eq("id", a.id);
    await audit("alerta_atendido", a.id);
    return NextResponse.json({ ok: true });
  }

  if (b.op === "approval") {
    if (ctx.role !== "admin") return bad("Só a administração decide aprovações.", 403);
    const { data: ap } = await db.from("approvals").select("*").eq("id", String(b.id)).maybeSingle();
    if (!ap || ap.status !== "pendente") return bad("Pedido já decidido.", 409);
    const ok = b.ok === true;
    const { data: enr } = await db.from("enrollments").select("client_email, partner_email").eq("id", ap.enrollment_id).single();
    const mail = (subject: string, body: string) => db.from("email_log").insert({ to_email: enr!.client_email, subject, body });
    const when = (iso: string) => new Date(iso.replace(" ", "T")).toLocaleString("pt-BR", { weekday: "long", day: "2-digit", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });

    if (ap.kind === "horario_noturno") {
      const { data: a } = await db.from("appointments").select("*").eq("id", ap.ref_id).maybeSingle();
      if (a) {
        await db.from("appointments").update({ status: ok ? "confirmado" : "cancelado" }).eq("id", a.id);
        if (ok) await mail(`Encontro ${a.session_no} confirmado`, `${when(a.starts_at)}.${a.meet_url ? ` Link do Meet: ${a.meet_url}` : ""}`);
        else await mail("Horário não disponível", `Não foi possível confirmar ${when(a.starts_at)}. O crédito foi devolvido; escolha outro horário.`);
      }
    }
    if (ap.kind === "remarcacao_fora_prazo" && ok && ap.payload) {
      const { data: old } = await db.from("appointments").select("*").eq("id", ap.ref_id).maybeSingle();
      if (old) {
        const { error } = await db.from("appointments").insert({ enrollment_id: old.enrollment_id, therapist_id: old.therapist_id, session_no: old.session_no, starts_at: ap.payload, status: "confirmado", meet_url: old.meet_url });
        if (error) return bad("O novo horário já foi ocupado. Recuse o pedido ou peça outro horário.", 409);
        await db.from("appointments").update({ status: "remarcado" }).eq("id", old.id);
        await mail(`Encontro ${old.session_no} remarcado`, `Novo horário: ${when(ap.payload)}.${old.meet_url ? ` Link do Meet: ${old.meet_url}` : ""}`);
      }
    }
    await db.from("approvals").update({ status: ok ? "aprovado" : "recusado", decided_by: ctx.userId }).eq("id", ap.id);
    await audit(ok ? "aprovacao" : "recusa", `${ap.kind} · ${ap.ref_id}`);
    return NextResponse.json({ ok: true });
  }

  return bad("Operação desconhecida.");
}
