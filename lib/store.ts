"use client";

import { useSyncExternalStore } from "react";
import { baseDB } from "./seed";
import { demoData } from "./demo";
import { gateway, feeFor } from "./payments";
import { creditsAvailable, localISO, newMeetUrl, parseLocal, withinFreeChange } from "./agenda";
import { hasRisk, uid } from "./format";
import { writeHolidays, writeProgram, writeSettings, writeTherapist, type Catalog } from "./catalog";
import type {
  Appointment,
  Approval,
  AuditEntry,
  Checkin,
  DB,
  Enrollment,
  Payment,
  PaymentMethod,
  Program,
  Role,
  Session,
  Settings,
  Therapist,
} from "./types";

type Result = { ok: true } | { ok: false; error: string };
const KEY = "aurora.db.v2";
let state: DB = baseDB;
let loaded = false;
const listeners = new Set<() => void>();

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* armazenamento indisponível: segue em memória */
  }
}
function emit() {
  listeners.forEach((l) => l());
}
function load() {
  if (loaded) return;
  loaded = true;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      state = { ...baseDB, ...JSON.parse(raw) };
      return;
    }
  } catch {
    /* ignora */
  }
  state = demoData({ ...baseDB }, new Date());
  persist();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY && e.newValue) {
      try {
        state = JSON.parse(e.newValue);
        emit();
      } catch {
        /* ignora */
      }
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}
const getSnapshot = () => {
  load();
  return state;
};
const getServerSnapshot = () => baseDB;

export function useDB(): DB {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
/** true depois que o navegador carregou os dados locais (evita piscar “não encontrado”). */
export function useReady() {
  return useSyncExternalStore(
    subscribe,
    () => loaded,
    () => false,
  );
}

function mutate(fn: (d: DB) => void) {
  load();
  const next = structuredClone(state);
  fn(next);
  state = next;
  persist();
  emit();
}

const now = () => new Date().toISOString();
const audit = (d: DB, actor: string, action: string, detail: string) => {
  const e: AuditEntry = { id: uid("aud"), at: now(), actor, action, detail };
  d.audit.unshift(e);
};
const mail = (d: DB, to: string, subject: string, body: string) =>
  d.outbox.unshift({ id: uid("mail"), to, subject, body, createdAt: now() });

export const fmtWhen = (iso: string) =>
  parseLocal(iso).toLocaleString("pt-BR", { weekday: "long", day: "2-digit", month: "long", hour: "2-digit", minute: "2-digit" });

/* ——————————————————— Sessão (login simulado) ——————————————————— */
export const actions = {
  loginByEmail(email: string): Role | null {
    load();
    const e = email.trim().toLowerCase();
    if (e === "admin@institutoaurora.example") {
      mutate((d) => (d.session = { email: e, role: "admin", name: "Administração" }));
      return "admin";
    }
    const th = state.therapists.find((t) => t.email.toLowerCase() === e);
    if (th) {
      mutate((d) => (d.session = { email: e, role: "terapeuta", name: th.name, therapistId: th.id }));
      return "terapeuta";
    }
    const enr = state.enrollments.find(
      (x) => x.clientEmail.toLowerCase() === e || x.partner?.email.toLowerCase() === e,
    );
    if (enr) {
      const name = enr.clientEmail.toLowerCase() === e ? enr.clientName : enr.partner!.name;
      mutate((d) => {
        d.session = { email: e, role: "cliente", name };
        const en = d.enrollments.find((x) => x.id === enr.id)!;
        if (en.partner && en.partner.email.toLowerCase() === e) en.partner.status = "ativo";
      });
      return "cliente";
    }
    return null;
  },
  logout() {
    mutate((d) => (d.session = null));
  },
  currentSession(): Session | null {
    load();
    return state.session;
  },
  setSession(sess: Session | null) {
    mutate((d) => (d.session = sess));
  },
  /** Catálogo vindo do Supabase (fonte de verdade). Mantém o que é local: matrículas, agenda etc. */
  setCatalog(c: Catalog) {
    mutate((d) => {
      d.tracks = c.tracks;
      d.programs = c.programs;
      d.therapists = c.therapists;
      d.holidays = c.holidays;
      d.settings = { ...d.settings, ...c.settings };
    });
  },
  resetDemo() {
    loaded = true;
    state = demoData({ ...baseDB }, new Date());
    persist();
    emit();
  },

  /* ——————————————————— Checkout ——————————————————— */
  createCheckout(input: {
    program: Program;
    therapistId: string;
    name: string;
    email: string;
    phone: string;
    cpfMasked: string;
    method: PaymentMethod;
    installments: number;
  }) {
    load();
    const { program, method, installments } = input;
    const fee = feeFor(method, program.priceCents, installments, state.settings);
    const enrollmentId = uid("enr");
    const paymentId = uid("pay");
    const charge = gateway.createCharge(
      { amountCents: program.priceCents + fee, method, installments, description: program.name },
      state.settings,
    );
    mutate((d) => {
      const en: Enrollment = {
        id: enrollmentId,
        programId: program.id,
        therapistId: input.therapistId,
        clientName: input.name,
        clientEmail: input.email.trim().toLowerCase(),
        phone: input.phone,
        cpfMasked: input.cpfMasked,
        status: "aguardando_pagamento",
        creditsTotal: program.sessions.length,
        creditAdjust: 0,
        priceCents: program.priceCents,
        paymentId,
        consentVersion: d.settings.consentVersion,
        consentAt: now(),
        createdAt: now(),
      };
      const pay: Payment = {
        id: paymentId,
        enrollmentId,
        gateway: gateway.name,
        method,
        amountCents: program.priceCents + fee,
        feeCents: fee,
        installments,
        status: method === "pix_direto" ? "aguardando_confirmacao" : "pendente",
        externalId: charge.externalId,
        pixCode: charge.pixCode,
        expiresAt: charge.expiresAt,
        createdAt: now(),
      };
      d.enrollments.unshift(en);
      d.payments.unshift(pay);
      if (method === "pix_direto" && d.settings.pixDirectNeedsApproval) {
        d.approvals.unshift({
          id: uid("apr"),
          kind: "pix_direto",
          refId: paymentId,
          enrollmentId,
          createdAt: now(),
          status: "pendente",
        });
      }
    });
    return { enrollmentId, paymentId };
  },

  /** Equivale ao webhook de “pagamento aprovado”: ativa a matrícula, sem ação da equipe. */
  approvePayment(paymentId: string, actor = "gateway (webhook)") {
    mutate((d) => {
      const pay = d.payments.find((p) => p.id === paymentId);
      if (!pay || pay.status === "aprovado") return;
      pay.status = "aprovado";
      const en = d.enrollments.find((e) => e.id === pay.enrollmentId)!;
      en.status = "ativa";
      const prog = d.programs.find((p) => p.id === en.programId)!;
      mail(
        d,
        en.clientEmail,
        `Bem-vinda(o) ao ${prog.name}`,
        `Seu pagamento foi confirmado e seus ${en.creditsTotal} encontros já estão liberados. Entre na sua jornada para agendar.`,
      );
      audit(d, actor, "pagamento_aprovado", `${pay.externalId} · matrícula ${en.id}`);
    });
  },
  expirePayment(paymentId: string) {
    mutate((d) => {
      const pay = d.payments.find((p) => p.id === paymentId);
      if (pay && pay.status === "pendente") pay.status = "expirado";
    });
  },
  /** Gera um novo Pix para o mesmo pedido. */
  renewPix(paymentId: string) {
    mutate((d) => {
      const pay = d.payments.find((p) => p.id === paymentId);
      if (!pay) return;
      const charge = gateway.createCharge(
        { amountCents: pay.amountCents, method: "pix", installments: 1, description: "renovação" },
        d.settings,
      );
      pay.status = "pendente";
      pay.pixCode = charge.pixCode;
      pay.expiresAt = charge.expiresAt;
      pay.externalId = charge.externalId;
    });
  },
  refundPayment(paymentId: string) {
    mutate((d) => {
      const pay = d.payments.find((p) => p.id === paymentId);
      if (!pay) return;
      pay.status = "estornado";
      const en = d.enrollments.find((e) => e.id === pay.enrollmentId);
      if (en) en.status = "cancelada";
      audit(d, d.session?.name ?? "admin", "estorno", `${pay.externalId} · ${pay.amountCents / 100}`);
    });
  },

  /* ——————————————————— Agenda ——————————————————— */
  scheduleMany(enrollmentId: string, starts: string[], actor: string) {
    mutate((d) => {
      const en = d.enrollments.find((e) => e.id === enrollmentId);
      if (!en) return;
      const mine = d.appointments.filter((a) => a.enrollmentId === enrollmentId);
      const taken = new Set(mine.filter((a) => !["cancelado", "remarcado"].includes(a.status)).map((a) => a.sessionNo));
      const prog = d.programs.find((p) => p.id === en.programId)!;
      const free = prog.sessions.map((s) => s.no).filter((n) => !taken.has(n));
      const sorted = [...starts].sort();
      sorted.slice(0, free.length).forEach((start, i) => {
        const late = d.settings.lateSlotNeedsApproval && parseLocal(start).getHours() >= d.settings.approvalFromHour;
        const ap: Appointment = {
          id: uid("apt"),
          enrollmentId,
          therapistId: en.therapistId,
          sessionNo: free[i],
          start,
          status: late ? "aguardando_aprovacao" : "confirmado",
          meetUrl: newMeetUrl(),
          needsApproval: late,
          createdAt: now(),
        };
        d.appointments.push(ap);
        if (late) {
          d.approvals.unshift({ id: uid("apr"), kind: "horario_noturno", refId: ap.id, enrollmentId, createdAt: now(), status: "pendente" });
        } else {
          mail(
            d,
            en.clientEmail,
            `Encontro ${ap.sessionNo} confirmado`,
            `${fmtWhen(start)}. Link do Meet: ${ap.meetUrl}`,
          );
          if (en.partner) mail(d, en.partner.email, `Encontro ${ap.sessionNo} confirmado`, `${fmtWhen(start)}. Link do Meet: ${ap.meetUrl}`);
        }
      });
      audit(d, actor, "agendamento", `${sorted.length} encontro(s) · ${en.id}`);
    });
  },

  /** Cancela dentro do prazo e devolve o crédito. */
  cancelAppointment(id: string, actor: string) {
    mutate((d) => {
      const a = d.appointments.find((x) => x.id === id);
      if (!a) return;
      a.status = "cancelado";
      d.approvals.filter((p) => p.refId === id && p.status === "pendente").forEach((p) => (p.status = "recusado"));
      audit(d, actor, "cancelamento", `Encontro ${a.sessionNo} · crédito devolvido`);
    });
  },

  rescheduleAppointment(id: string, newStart: string, actor: string): "ok" | "aprovacao" {
    load();
    const a = state.appointments.find((x) => x.id === id);
    if (!a) return "ok";
    const free = withinFreeChange(a.start, new Date(), state.settings);
    let result: "ok" | "aprovacao" = "ok";
    mutate((d) => {
      const old = d.appointments.find((x) => x.id === id)!;
      if (!free && d.settings.lateRescheduleNeedsApproval) {
        d.approvals.unshift({
          id: uid("apr"),
          kind: "remarcacao_fora_prazo",
          refId: id,
          payload: newStart,
          enrollmentId: old.enrollmentId,
          createdAt: now(),
          status: "pendente",
        });
        result = "aprovacao";
        return;
      }
      applyReschedule(d, old, newStart);
      audit(d, actor, "remarcacao", `Encontro ${old.sessionNo} → ${newStart}`);
    });
    return result;
  },

  setAppointmentStatus(id: string, status: Appointment["status"], actor: string) {
    mutate((d) => {
      const a = d.appointments.find((x) => x.id === id);
      if (!a) return;
      a.status = status;
      audit(d, actor, "status_encontro", `${a.sessionNo} → ${status}`);
    });
  },

  /* ——————————————————— Aprovações ——————————————————— */
  resolveApproval(id: string, ok: boolean, actor: string) {
    mutate((d) => {
      const ap = d.approvals.find((x) => x.id === id);
      if (!ap || ap.status !== "pendente") return;
      ap.status = ok ? "aprovado" : "recusado";
      if (ap.kind === "horario_noturno") {
        const a = d.appointments.find((x) => x.id === ap.refId);
        if (a) {
          const en = d.enrollments.find((e) => e.id === a.enrollmentId)!;
          if (ok) {
            a.status = "confirmado";
            mail(d, en.clientEmail, `Encontro ${a.sessionNo} confirmado`, `${fmtWhen(a.start)}. Link do Meet: ${a.meetUrl}`);
            if (en.partner) mail(d, en.partner.email, `Encontro ${a.sessionNo} confirmado`, `${fmtWhen(a.start)}. Link do Meet: ${a.meetUrl}`);
          } else {
            a.status = "cancelado";
            mail(d, en.clientEmail, `Horário não disponível`, `Não foi possível confirmar ${fmtWhen(a.start)}. O crédito foi devolvido; escolha outro horário.`);
          }
        }
      }
      if (ap.kind === "pix_direto") {
        const pay = d.payments.find((p) => p.id === ap.refId);
        const en = d.enrollments.find((e) => e.id === ap.enrollmentId);
        if (pay && en) {
          if (ok) {
            pay.status = "aprovado";
            en.status = "ativa";
            mail(d, en.clientEmail, "Pagamento confirmado", "Seus encontros já estão liberados. Entre na sua jornada para agendar.");
          } else {
            pay.status = "expirado";
            en.status = "cancelada";
          }
        }
      }
      if (ap.kind === "remarcacao_fora_prazo" && ok && ap.payload) {
        const old = d.appointments.find((x) => x.id === ap.refId);
        if (old) applyReschedule(d, old, ap.payload);
      }
      audit(d, actor, ok ? "aprovacao" : "recusa", `${ap.kind} · ${ap.refId}`);
    });
  },

  /* ——————————————————— Jornada ——————————————————— */
  invitePartner(enrollmentId: string, name: string, email: string) {
    mutate((d) => {
      const en = d.enrollments.find((e) => e.id === enrollmentId);
      if (!en) return;
      en.partner = { name, email: email.trim().toLowerCase(), status: "convidado" };
      mail(
        d,
        en.partner.email,
        `${en.clientName} convidou você para a jornada`,
        `Entre com este e-mail para acompanhar os encontros e receber o link do Meet.`,
      );
    });
  },
  saveCheckin(input: Omit<Checkin, "id" | "risk" | "createdAt">): { risk: boolean } {
    const risk = hasRisk(`${input.text} ${input.taskAnswer}`);
    mutate((d) => {
      const c: Checkin = { ...input, id: uid("chk"), risk, createdAt: now() };
      d.checkins.unshift(c);
      if (risk) d.alerts.unshift({ id: uid("alt"), enrollmentId: input.enrollmentId, checkinId: c.id, createdAt: now(), handled: false });
    });
    return { risk };
  },

  /* ——————————————————— Terapeuta ——————————————————— */
  addNote(enrollmentId: string, sessionNo: number, text: string) {
    mutate((d) => {
      d.notes.unshift({ id: uid("note"), enrollmentId, sessionNo, text, createdAt: now() });
    });
  },
  handleAlert(id: string) {
    mutate((d) => {
      const a = d.alerts.find((x) => x.id === id);
      if (a) a.handled = true;
    });
  },

  /* ——————————————————— Admin ——————————————————— */
  adjustCredits(enrollmentId: string, delta: number, reason: string, actor: string) {
    mutate((d) => {
      const en = d.enrollments.find((e) => e.id === enrollmentId);
      if (!en) return;
      en.creditAdjust += delta;
      audit(d, actor, "ajuste_creditos", `${en.clientName}: ${delta > 0 ? "+" : ""}${delta} · ${reason}`);
    });
  },
  async saveProgram(p: Program): Promise<Result> {
    load();
    if (state.session?.real) {
      const r = await writeProgram(p);
      if (!r.ok) return r;
    }
    mutate((d) => {
      const i = d.programs.findIndex((x) => x.id === p.id);
      if (i >= 0) d.programs[i] = p;
      else d.programs.push(p);
      audit(d, d.session?.name ?? "admin", "programa_salvo", p.name);
    });
    return { ok: true };
  },
  async saveSettings(s: Settings): Promise<Result> {
    load();
    if (state.session?.real) {
      const r = await writeSettings(s);
      if (!r.ok) return r;
    }
    mutate((d) => {
      d.settings = s;
      audit(d, d.session?.name ?? "admin", "configuracoes", "Configurações atualizadas");
    });
    return { ok: true };
  },
  async saveTherapist(t: Therapist): Promise<Result> {
    load();
    if (state.session?.real) {
      const r = await writeTherapist(t);
      if (!r.ok) return r;
    }
    mutate((d) => {
      const i = d.therapists.findIndex((x) => x.id === t.id);
      if (i >= 0) d.therapists[i] = t;
      audit(d, d.session?.name ?? "admin", "terapeuta_salvo", t.name);
    });
    return { ok: true };
  },
  async setHolidays(list: string[]): Promise<Result> {
    load();
    const clean = [...new Set(list)].sort();
    if (state.session?.real) {
      const r = await writeHolidays(clean);
      if (!r.ok) return r;
    }
    mutate((d) => {
      d.holidays = clean;
    });
    return { ok: true };
  },
};

function applyReschedule(d: DB, old: Appointment, newStart: string) {
  const en = d.enrollments.find((e) => e.id === old.enrollmentId)!;
  old.status = "remarcado";
  const ap: Appointment = {
    id: uid("apt"),
    enrollmentId: old.enrollmentId,
    therapistId: old.therapistId,
    sessionNo: old.sessionNo,
    start: newStart,
    status: "confirmado",
    meetUrl: old.meetUrl,
    needsApproval: false,
    createdAt: now(),
  };
  d.appointments.push(ap);
  mail(d, en.clientEmail, `Encontro ${ap.sessionNo} remarcado`, `Novo horário: ${fmtWhen(newStart)}. Link do Meet: ${ap.meetUrl}`);
  if (en.partner) mail(d, en.partner.email, `Encontro ${ap.sessionNo} remarcado`, `Novo horário: ${fmtWhen(newStart)}. Link do Meet: ${ap.meetUrl}`);
}

/* ——————————————————— Seletores ——————————————————— */
export function enrollmentsFor(db: DB, email: string) {
  const e = email.toLowerCase();
  return db.enrollments.filter(
    (x) => x.status !== "cancelada" && (x.clientEmail.toLowerCase() === e || x.partner?.email.toLowerCase() === e),
  );
}
export const apptsOf = (db: DB, enrollmentId: string) => db.appointments.filter((a) => a.enrollmentId === enrollmentId);
export const creditsOf = (db: DB, en: Enrollment) =>
  creditsAvailable(en.creditsTotal, en.creditAdjust, apptsOf(db, en.id));
export const nowIso = () => localISO(new Date());
export type { Approval };
