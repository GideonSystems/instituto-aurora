/* eslint-disable @typescript-eslint/no-explicit-any -- linhas do banco sem tipos gerados; validadas campo a campo */
import { NextResponse } from "next/server";
import { sendMail } from "@/lib/server/mail";
import { enrollmentAccess, getCtx, loadSettings, type Ctx } from "@/lib/server/ctx";
import { creditsAvailable, daySlots, isBookable, parseLocal, startOfDay, withinFreeChange } from "@/lib/agenda";
import type { Appointment, Settings, Therapist } from "@/lib/types";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const ACTIVE = ["aguardando_aprovacao", "confirmado", "realizado", "falta"];
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

/** "Agora" no horário de Brasília (o servidor roda em UTC). */
const brNow = () => new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
const fmt = (iso: string) =>
  parseLocal(iso).toLocaleString("pt-BR", { weekday: "long", day: "2-digit", month: "long", hour: "2-digit", minute: "2-digit" });

async function context(ctx: Ctx, e: Record<string, any>) {
  const [settings, th, hol, mine] = await Promise.all([
    loadSettings(ctx.db),
    ctx.db.from("therapists").select("id, weekdays, start_hour, end_hour, name, short, email, bio, focus").eq("id", e.therapist_id).single(),
    ctx.db.from("holidays").select("day"),
    ctx.db.from("enrollments").select("id").or(`client_id.eq.${ctx.userId},partner_id.eq.${ctx.userId}`),
  ]);
  const t = th.data!;
  const { data: priv } = await ctx.db.from("therapist_private").select("meet_url").eq("therapist_id", t.id).maybeSingle();
  const therapist: Therapist = {
    id: t.id, name: t.name, short: t.short, email: t.email, bio: t.bio ?? "", focus: t.focus ?? [],
    weekdays: t.weekdays, startHour: t.start_hour, endHour: t.end_hour, programIds: "all",
  };
  const { data: apts } = await ctx.db
    .from("appointments").select("id, enrollment_id, therapist_id, session_no, starts_at, status")
    .in("status", ACTIVE).or(`therapist_id.eq.${t.id},enrollment_id.in.(${(mine.data ?? []).map((m) => m.id).join(",") || "00000000-0000-0000-0000-000000000000"})`);
  const appointments = (apts ?? []).map((a) => ({
    id: a.id, enrollmentId: a.enrollment_id, therapistId: a.therapist_id, sessionNo: a.session_no,
    start: String(a.starts_at).replace(" ", "T").slice(0, 16), status: a.status,
  })) as unknown as Appointment[];
  return {
    settings, therapist, meetUrl: (priv?.meet_url as string | null) ?? null, holidays: (hol.data ?? []).map((h) => h.day as string),
    appointments, clientIds: (mine.data ?? []).map((m) => m.id as string),
  };
}

function slotFor(iso: string, c: Awaited<ReturnType<typeof context>>, ignoreId?: string) {
  const day = startOfDay(parseLocal(iso));
  return daySlots(day, {
    settings: c.settings, holidays: c.holidays, appointments: c.appointments, therapist: c.therapist,
    now: brNow(), clientEnrollmentIds: c.clientIds, ignoreAppointmentId: ignoreId,
  }).find((s) => s.iso === iso);
}

const isLate = (iso: string, s: Settings) => s.lateSlotNeedsApproval && Number(iso.slice(11, 13)) >= s.approvalFromHour;

async function mail(ctx: Ctx, to: string, subject: string, body: string) {
  await sendMail(ctx.db, to, subject, body);
}
const audit = (ctx: Ctx, action: string, detail: string) => ctx.db.from("audit_log").insert({ actor: ctx.name, action, detail });

export async function POST(req: Request) {
  const ctx = await getCtx();
  if (!ctx) return bad("Faça login para continuar.", 401);
  const b = (await req.json().catch(() => null)) as { op?: string; enrollmentId?: string; id?: string; starts?: string[]; start?: string; status?: string } | null;
  if (!b?.op) return bad("Requisição inválida.");

  /* Psicanalista/admin: marcar realizado ou falta */
  if (b.op === "status") {
    if (!b.id || !["realizado", "falta", "confirmado"].includes(b.status ?? "")) return bad("Requisição inválida.");
    const { data: a } = await ctx.db.from("appointments").select("id, enrollment_id, session_no").eq("id", b.id).maybeSingle();
    if (!a) return bad("Encontro não encontrado.", 404);
    const acc = await enrollmentAccess(ctx, a.enrollment_id);
    if (!acc || !(acc.isTherapist || acc.isAdmin)) return bad("Sem permissão.", 403);
    if (b.status !== "confirmado") {
      const { data: ap } = await ctx.db.from("appointments").select("starts_at").eq("id", b.id).single();
      if (ap && parseLocal(String(ap.starts_at).replace(" ", "T").slice(0, 16)) > brNow()) return bad("O encontro ainda não começou.", 409);
    }
    await ctx.db.from("appointments").update({ status: b.status }).eq("id", b.id);
    await audit(ctx, "status_encontro", `${a.session_no} → ${b.status}`);
    return NextResponse.json({ ok: true });
  }

  /* Cliente: agendar, cancelar e remarcar */
  if (b.op === "schedule") {
    if (!b.enrollmentId || !Array.isArray(b.starts) || !b.starts.length || b.starts.some((s) => !ISO.test(s))) return bad("Horários inválidos.");
    const acc = await enrollmentAccess(ctx, b.enrollmentId);
    if (!acc?.isMember) return bad("Matrícula não encontrada.", 404);
    const e = acc.e;
    if (e.status !== "ativa") return bad("A matrícula ainda não está ativa.", 409);
    // A matrícula já tem o id do programa: as duas leituras saem juntas, sem buscar o programa antes.
    const [c, { data: tmpl }] = await Promise.all([
      context(ctx, e),
      ctx.db.from("program_sessions_template").select("no").eq("program_id", e.program_id).order("no"),
    ]);
    const mine = c.appointments.filter((a) => a.enrollmentId === e.id);
    const taken = new Set(mine.map((a) => a.sessionNo));
    const free = (tmpl ?? []).map((s) => s.no as number).filter((n) => !taken.has(n));
    const credits = creditsAvailable(e.credits_total, e.credit_adjust, mine);
    const starts = [...new Set(b.starts)].sort();
    if (starts.length > Math.min(free.length, credits)) return bad("Você não tem créditos suficientes para tantos encontros.", 409);

    const made: string[] = [];
    for (let i = 0; i < starts.length; i++) {
      const sl = slotFor(starts[i], c);
      if (!sl || !isBookable(sl.state)) return bad(`O horário ${fmt(starts[i])} não está mais disponível. Escolha outro.`, 409);
      const late = isLate(starts[i], c.settings);
      const { data: ins, error } = await ctx.db.from("appointments").insert({
        enrollment_id: e.id, therapist_id: e.therapist_id, session_no: free[i], starts_at: starts[i],
        status: late ? "aguardando_aprovacao" : "confirmado", meet_url: c.meetUrl, needs_approval: late,
      }).select("id").single();
      if (error || !ins) return bad(`O horário ${fmt(starts[i])} acabou de ser ocupado. Escolha outro.`, 409);
      made.push(ins.id);
      if (late) {
        await ctx.db.from("approvals").insert({ kind: "horario_noturno", ref_id: ins.id, enrollment_id: e.id });
      } else {
        const body = `${fmt(starts[i])}.${c.meetUrl ? ` Link do Meet: ${c.meetUrl}` : " O link do Meet será enviado pela psicanalista."}`;
        await mail(ctx, e.client_email, `Encontro ${free[i]} confirmado`, body);
        if (e.partner_email) await mail(ctx, e.partner_email, `Encontro ${free[i]} confirmado`, body);
      }
    }
    await audit(ctx, "agendamento", `${starts.length} encontro(s) · ${e.id}`);
    return NextResponse.json({ ok: true, result: starts.some((s) => isLate(s, c.settings)) ? "aprovacao" : "ok" });
  }

  if (b.op === "cancel" || b.op === "reschedule") {
    if (!b.id) return bad("Requisição inválida.");
    const { data: a } = await ctx.db.from("appointments").select("*").eq("id", b.id).maybeSingle();
    if (!a) return bad("Encontro não encontrado.", 404);
    const acc = await enrollmentAccess(ctx, a.enrollment_id);
    if (!acc?.isMember) return bad("Sem permissão.", 403);
    if (!["confirmado", "aguardando_aprovacao"].includes(a.status)) return bad("Este encontro não pode mais ser alterado.", 409);
    const c = await context(ctx, acc.e);
    const startIso = String(a.starts_at).replace(" ", "T").slice(0, 16);
    const free = withinFreeChange(startIso, brNow(), c.settings);

    if (b.op === "cancel") {
      if (!free) return bad(`Faltam menos de ${c.settings.rescheduleDeadlineHours} horas: peça uma remarcação.`, 422);
      await ctx.db.from("appointments").update({ status: "cancelado" }).eq("id", a.id);
      await ctx.db.from("approvals").update({ status: "recusado" }).eq("ref_id", a.id).eq("status", "pendente");
      await audit(ctx, "cancelamento", `Encontro ${a.session_no} · crédito devolvido`);
      return NextResponse.json({ ok: true });
    }

    if (!b.start || !ISO.test(b.start)) return bad("Novo horário inválido.");
    const sl = slotFor(b.start, c, a.id);
    if (!sl || !isBookable(sl.state)) return bad(`O horário ${fmt(b.start)} não está disponível.`, 409);
    if (!free && c.settings.lateRescheduleNeedsApproval) {
      await ctx.db.from("approvals").insert({ kind: "remarcacao_fora_prazo", ref_id: a.id, payload: b.start, enrollment_id: a.enrollment_id });
      await audit(ctx, "remarcacao_pedida", `Encontro ${a.session_no} → ${b.start}`);
      return NextResponse.json({ ok: true, result: "aprovacao" });
    }
    const late = isLate(b.start, c.settings);
    const { data: ins, error } = await ctx.db.from("appointments").insert({
      enrollment_id: a.enrollment_id, therapist_id: a.therapist_id, session_no: a.session_no, starts_at: b.start,
      status: late ? "aguardando_aprovacao" : "confirmado", meet_url: a.meet_url ?? c.meetUrl, needs_approval: late,
    }).select("id").single();
    if (error || !ins) return bad("Esse horário acabou de ser ocupado. Escolha outro.", 409);
    await ctx.db.from("appointments").update({ status: "remarcado" }).eq("id", a.id);
    if (late) await ctx.db.from("approvals").insert({ kind: "horario_noturno", ref_id: ins.id, enrollment_id: a.enrollment_id });
    else await mail(ctx, acc.e.client_email, `Encontro ${a.session_no} remarcado`, `Novo horário: ${fmt(b.start)}.${a.meet_url ? ` Link do Meet: ${a.meet_url}` : ""}`);
    await audit(ctx, "remarcacao", `Encontro ${a.session_no} → ${b.start}`);
    return NextResponse.json({ ok: true, result: late ? "aprovacao" : "ok" });
  }

  return bad("Operação desconhecida.");
}
