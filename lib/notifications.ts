import { apptsOf, creditsOf, enrollmentsFor } from "./store";
import { fmtShort, hoursUntil, parseLocal } from "./agenda";
import type { DB } from "./types";

export interface Item {
  id: string;
  title: string;
  text: string;
  href: string;
  /** "pendencia" some quando a pessoa resolve; "aviso" é um fato (mensagem nova, encontro próximo). */
  kind: "pendencia" | "aviso";
  tone?: "alerta";
}

/** Pendências e avisos derivados dos dados da pessoa logada (sem tabela própria: sempre refletem o estado atual). */
export function deriveItems(db: DB, now: Date): Item[] {
  const s = db.session;
  if (!s) return [];
  const items: Item[] = [];
  const progName = (id: string) => db.programs.find((p) => p.id === id)?.name ?? "programa";

  if (s.role === "cliente") {
    for (const e of enrollmentsFor(db, s.email)) {
      const prog = db.programs.find((p) => p.id === e.programId);
      if (!prog) continue;
      if (e.status === "aguardando_pagamento") {
        items.push({ id: `pay:${e.id}`, kind: "pendencia", title: "Pagamento em análise", text: `Assim que o pagamento do ${prog.name} for confirmado, seus encontros são liberados.`, href: "/jornada" });
        continue;
      }
      if (e.status !== "ativa") continue;
      const appts = apptsOf(db, e.id);
      const live = appts.filter((a) => !["cancelado", "remarcado"].includes(a.status));
      const unscheduled = prog.sessions.filter((x) => !live.some((a) => a.sessionNo === x.no)).length;
      const credits = creditsOf(db, e);
      if (unscheduled > 0 && credits > 0)
        items.push({ id: `sched:${e.id}:${unscheduled}`, kind: "pendencia", title: Math.min(unscheduled, credits) === 1 ? "Agendar 1 encontro" : `Agendar ${Math.min(unscheduled, credits)} encontros`, text: `${progName(e.programId)}: você tem créditos esperando horário.`, href: "/jornada" });
      const weekAgo = now.getTime() - 7 * 864e5;
      const mine = db.checkins.filter((c) => c.enrollmentId === e.id && c.authorEmail === s.email);
      const started = live.some((a) => ["confirmado", "realizado", "aguardando_aprovacao"].includes(a.status));
      if (started && !mine.some((c) => new Date(c.createdAt).getTime() > weekAgo))
        items.push({ id: `chk:${e.id}`, kind: "pendencia", title: "Fazer o check-in da semana", text: "Conte como foi a sua semana e a tarefa. Só a sua psicanalista lê.", href: "/jornada" });
      if (prog.format === "casal" && !e.partner && e.clientEmail === s.email)
        items.push({ id: `partner:${e.id}`, kind: "pendencia", title: "Convidar o(a) parceiro(a)", text: "Os dois precisam do acesso para acompanhar os encontros.", href: "/jornada" });
      live.filter((a) => a.status === "aguardando_aprovacao").forEach((a) =>
        items.push({ id: `await:${a.id}`, kind: "aviso", title: "Horário aguardando confirmação", text: `Encontro ${a.sessionNo}, ${fmtShort(a.start)}. A equipe confirma e você recebe o aviso.`, href: "/jornada" }));
      live.filter((a) => a.status === "confirmado" && hoursUntil(a.start, now) > 0 && hoursUntil(a.start, now) <= 48).forEach((a) =>
        items.push({ id: `soon:${a.id}`, kind: "aviso", title: `Encontro ${a.sessionNo} em breve`, text: `${fmtShort(a.start)}. O botão do Meet abre 15 minutos antes.`, href: "/jornada" }));
      db.messages.filter((m) => m.enrollmentId === e.id && m.authorRole === "terapeuta" && m.memberEmail.toLowerCase() === s.email.toLowerCase()).slice(-3).forEach((m) =>
        items.push({ id: `msg:${m.id}`, kind: "aviso", title: "Resposta da sua psicanalista", text: m.body.slice(0, 90), href: "/jornada" }));
    }
  }

  if (s.role === "terapeuta") {
    const mine = db.enrollments.filter((e) => e.therapistId === s.therapistId && e.status === "ativa");
    db.alerts.filter((a) => !a.handled && mine.some((e) => e.id === a.enrollmentId)).forEach((a) =>
      items.push({ id: `alert:${a.id}`, kind: "pendencia", tone: "alerta", title: "Sinal de risco a atender", text: mine.find((e) => e.id === a.enrollmentId)?.clientName ?? "", href: `/terapeuta/paciente/${a.enrollmentId}` }));
    db.appointments.filter((a) => a.therapistId === s.therapistId && a.status === "confirmado" && hoursUntil(a.start, now) < -1).forEach((a) =>
      items.push({ id: `mark:${a.id}`, kind: "pendencia", title: "Marcar como realizado ou falta", text: `Encontro ${a.sessionNo} de ${mine.find((e) => e.id === a.enrollmentId)?.clientName ?? ""}, ${fmtShort(a.start)}.`, href: `/terapeuta/paciente/${a.enrollmentId}` }));
    db.messages.filter((m) => m.authorRole === "cliente" && mine.some((e) => e.id === m.enrollmentId)).slice(-5).forEach((m) =>
      items.push({ id: `msg:${m.id}`, kind: "aviso", title: "Nova dúvida de paciente", text: m.body.slice(0, 90), href: `/terapeuta/paciente/${m.enrollmentId}` }));
    db.appointments.filter((a) => a.therapistId === s.therapistId && a.status === "confirmado" && parseLocal(a.start).toDateString() === now.toDateString() && hoursUntil(a.start, now) > 0).forEach((a) =>
      items.push({ id: `today:${a.id}`, kind: "aviso", title: "Encontro hoje", text: `${fmtShort(a.start)} · ${mine.find((e) => e.id === a.enrollmentId)?.clientName ?? ""}`, href: `/terapeuta/paciente/${a.enrollmentId}` }));
  }

  if (s.role === "admin") {
    db.approvals.filter((a) => a.status === "pendente").forEach((a) =>
      items.push({ id: `apr:${a.id}`, kind: "pendencia", title: "Aprovação pendente", text: a.kind.replace(/_/g, " "), href: "/admin/aprovacoes" }));
    db.alerts.filter((a) => !a.handled).forEach((a) =>
      items.push({ id: `alert:${a.id}`, kind: "pendencia", tone: "alerta", title: "Alerta de risco sem atendimento", text: db.enrollments.find((e) => e.id === a.enrollmentId)?.clientName ?? "", href: "/admin/matriculas" }));
    db.payments.filter((p) => p.status === "aguardando_confirmacao").forEach((p) =>
      items.push({ id: `pix:${p.id}`, kind: "pendencia", title: "Pix direto para conferir", text: `R$ ${(p.amountCents / 100).toFixed(2)}`, href: "/admin/pagamentos" }));
    db.enrollments.filter((e) => now.getTime() - new Date(e.createdAt).getTime() < 864e5 && e.status === "ativa").forEach((e) =>
      items.push({ id: `new:${e.id}`, kind: "aviso", title: "Nova matrícula", text: `${e.clientName} · ${progName(e.programId)}`, href: "/admin/matriculas" }));
  }
  return items;
}
