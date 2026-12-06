"use client";

import { useSyncExternalStore } from "react";
import { coalesce } from "./coalesce";
import { baseDB } from "./seed";
import { demoData } from "./demo";
import { gateway, feeFor } from "./payments";
import { creditsAvailable, localISO, newMeetUrl, parseLocal, withinFreeChange } from "./agenda";
import { brl, hasRisk, uid } from "./format";
import { writeHolidays, writeProgram, writeSettings, writeTherapist, writeTrack, type Catalog } from "./catalog";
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
  Track,
} from "./types";

type Result = { ok: true } | { ok: false; error: string };
const KEY = "aurora.db.v2";
let state: DB = baseDB;
let loaded = false;
const listeners = new Set<() => void>();

let synced = false; // sessão real: true depois da primeira leitura do servidor

function persist() {
  try {
    if (state.session?.real) {
      // Conta real: guarda só o catálogo e quem está logado (sem dados pessoais),
      // para a próxima abertura já mostrar o cabeçalho e o catálogo certos, sem trocar a tela.
      const { tracks, programs, therapists, holidays, settings, session } = state;
      localStorage.setItem(KEY, JSON.stringify({ tracks, programs, therapists, holidays, settings, session, real: true }));
      return;
    }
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
      const saved = JSON.parse(raw);
      if (saved.real) {
        const { real: _r, ...rest } = saved; // eslint-disable-line @typescript-eslint/no-unused-vars
        state = { ...baseDB, ...rest };
      } else state = { ...baseDB, ...saved };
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
    () => loaded && (!state.session?.real || synced),
    () => false,
  );
}
/** true assim que os dados locais (catálogo) carregaram, sem esperar o login. */
export function useLoaded() {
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

/** Chama a API do servidor e, se deu certo, recarrega os dados reais. */
async function remote(url: string, body: unknown): Promise<{ ok: boolean; error?: string; [k: string]: unknown }> {
  try {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, error: data.error ?? "Algo deu errado. Tente de novo." };
    await actions.refresh();
    return { ok: true, ...data };
  } catch {
    return { ok: false, error: "Sem conexão. Verifique a internet e tente de novo." };
  }
}
let lastMe = "";
const pullMe = coalesce(async () => {
  try {
    const r = await fetch("/api/me", { cache: "no-store", signal: AbortSignal.timeout(15_000) });
    // A cada 20s quase sempre volta o mesmo: se nada mudou, não mexe no estado e nenhuma tela redesenha.
    const text = r.ok ? await r.text() : "";
    if (text && text !== lastMe) {
      lastMe = text;
      actions.setServerData(JSON.parse(text));
    }
  } catch {
    /* sem rede: mantém o que já está na tela */
  }
  if (!synced) {
    synced = true;
    emit();
  }
}, { rerun: true });
const isReal = () => state.session?.real === true;
export type ActResult = { ok: boolean; error?: string; result?: "ok" | "aprovacao"; risk?: boolean };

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
    lastMe = "";
    if (state.session?.real) {
      // Sai da conta real: descarta os dados dela da memória e volta à demonstração local.
      const keep = { tracks: state.tracks, programs: state.programs, therapists: state.therapists, holidays: state.holidays, settings: state.settings };
      state = { ...demoData({ ...baseDB, ...keep }, new Date()), session: null };
      persist();
      emit();
      return;
    }
    mutate((d) => (d.session = null));
  },
  currentSession(): Session | null {
    load();
    return state.session;
  },
  setSession(sess: Session | null) {
    mutate((d) => (d.session = sess));
  },
  /** Catálogo vindo do banco (fonte de verdade). Mantém o que é local: matrículas, agenda etc. */
  setCatalog(c: Catalog) {
    mutate((d) => {
      d.tracks = c.tracks;
      d.programs = c.programs;
      d.therapists = c.therapists;
      d.holidays = c.holidays;
      d.settings = { ...d.settings, ...c.settings };
    });
  },
  /** Dados reais da pessoa logada (vindos do servidor, já filtrados pelo papel dela). */
  setServerData(data: Partial<DB>) {
    mutate((d) => {
      Object.assign(d, data);
    });
  },
  /** Várias chamadas ao mesmo tempo (login, atualização a cada 20s, depois de cada ação) viram uma só ida ao servidor. */
  async refresh() {
    if (!state.session?.real) return;
    await pullMe();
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
  async refundPayment(paymentId: string): Promise<ActResult> {
    if (isReal()) return remote("/api/admin", { op: "refund", paymentId }) as Promise<ActResult>;
    mutate((d) => {
      const pay = d.payments.find((p) => p.id === paymentId);
      if (!pay) return;
      pay.status = "estornado";
      const en = d.enrollments.find((e) => e.id === pay.enrollmentId);
      if (en) en.status = "cancelada";
      audit(d, d.session?.name ?? "admin", "estorno", `${pay.externalId} · ${pay.amountCents / 100}`);
    });
    return { ok: true };
  },

  /* ——————————————————— Agenda ——————————————————— */
  async scheduleMany(enrollmentId: string, starts: string[], actor: string): Promise<ActResult> {
    if (isReal()) return remote("/api/agenda", { op: "schedule", enrollmentId, starts }) as Promise<ActResult>;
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
    return { ok: true, result: "ok" };
  },

  /** Cancela dentro do prazo e devolve o crédito. */
  async cancelAppointment(id: string, actor: string): Promise<ActResult> {
    if (isReal()) return remote("/api/agenda", { op: "cancel", id }) as Promise<ActResult>;
    mutate((d) => {
      const a = d.appointments.find((x) => x.id === id);
      if (!a) return;
      a.status = "cancelado";
      d.approvals.filter((p) => p.refId === id && p.status === "pendente").forEach((p) => (p.status = "recusado"));
      audit(d, actor, "cancelamento", `Encontro ${a.sessionNo} · crédito devolvido`);
    });
    return { ok: true };
  },

  async rescheduleAppointment(id: string, newStart: string, actor: string): Promise<ActResult> {
    if (isReal()) return remote("/api/agenda", { op: "reschedule", id, start: newStart }) as Promise<ActResult>;
    load();
    const a = state.appointments.find((x) => x.id === id);
    if (!a) return { ok: true, result: "ok" };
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
    return { ok: true, result };
  },

  async setAppointmentStatus(id: string, status: Appointment["status"], actor: string): Promise<ActResult> {
    if (isReal()) return remote("/api/agenda", { op: "status", id, status }) as Promise<ActResult>;
    mutate((d) => {
      const a = d.appointments.find((x) => x.id === id);
      if (!a) return;
      a.status = status;
      audit(d, actor, "status_encontro", `${a.sessionNo} → ${status}`);
    });
    return { ok: true };
  },

  /* ——————————————————— Aprovações ——————————————————— */
  async resolveApproval(id: string, ok: boolean, actor: string): Promise<ActResult> {
    if (isReal()) return remote("/api/journey", { op: "approval", id, ok }) as Promise<ActResult>;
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
    return { ok: true };
  },

  /* ——————————————————— Jornada ——————————————————— */
  async invitePartner(enrollmentId: string, name: string, email: string): Promise<ActResult> {
    if (isReal()) return remote("/api/journey", { op: "invite", enrollmentId, name, email }) as Promise<ActResult>;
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
    return { ok: true };
  },
  async saveCheckin(input: Omit<Checkin, "id" | "risk" | "createdAt">): Promise<ActResult> {
    if (isReal()) return remote("/api/journey", { op: "checkin", ...input }) as Promise<ActResult>;
    const risk = hasRisk(`${input.text} ${input.taskAnswer}`);
    mutate((d) => {
      const c: Checkin = { ...input, id: uid("chk"), risk, createdAt: now() };
      d.checkins.unshift(c);
      if (risk) d.alerts.unshift({ id: uid("alt"), enrollmentId: input.enrollmentId, checkinId: c.id, createdAt: now(), handled: false });
    });
    return { ok: true, risk };
  },
  /** Canal de dúvidas. `memberEmail` é obrigatório só para a psicanalista (quem recebe a resposta). */
  async sendMessage(enrollmentId: string, body: string, memberEmail?: string): Promise<ActResult> {
    if (isReal()) {
      // Otimista: a mensagem aparece na conversa na hora; a versão do servidor a substitui quando os dados recarregam.
      const tmp = uid("tmp");
      mutate((d) => {
        const s = d.session;
        d.messages.push({
          id: tmp, enrollmentId, memberEmail: memberEmail ?? s?.email ?? "",
          authorRole: s?.role === "terapeuta" ? "terapeuta" : "cliente", body, createdAt: now(), pending: true,
        });
      });
      const r = (await remote("/api/messages", { enrollmentId, body, memberEmail })) as ActResult;
      if (!r.ok) mutate((d) => { d.messages = d.messages.filter((m) => m.id !== tmp); });
      return r;
    }
    mutate((d) => {
      const s = d.session;
      const me = s?.email ?? "";
      d.messages.push({
        id: uid("msg"), enrollmentId, memberEmail: memberEmail ?? me,
        authorRole: s?.role === "terapeuta" ? "terapeuta" : "cliente", body, createdAt: now(),
      });
    });
    return { ok: true };
  },

  /* ——————————————————— Terapeuta ——————————————————— */
  async addNote(enrollmentId: string, sessionNo: number, text: string): Promise<ActResult> {
    if (isReal()) return remote("/api/journey", { op: "note", enrollmentId, sessionNo, text }) as Promise<ActResult>;
    mutate((d) => {
      d.notes.unshift({ id: uid("note"), enrollmentId, sessionNo, text, createdAt: now() });
    });
    return { ok: true };
  },
  async handleAlert(id: string): Promise<ActResult> {
    if (isReal()) return remote("/api/journey", { op: "alert", id }) as Promise<ActResult>;
    mutate((d) => {
      const a = d.alerts.find((x) => x.id === id);
      if (a) a.handled = true;
    });
    return { ok: true };
  },

  /* ——————————————————— Admin ——————————————————— */
  async adjustCredits(enrollmentId: string, delta: number, reason: string, actor: string): Promise<ActResult> {
    if (isReal()) return remote("/api/admin", { op: "credits", enrollmentId, delta, reason }) as Promise<ActResult>;
    mutate((d) => {
      const en = d.enrollments.find((e) => e.id === enrollmentId);
      if (!en) return;
      en.creditAdjust += delta;
      audit(d, actor, "ajuste_creditos", `${en.clientName}: ${delta > 0 ? "+" : ""}${delta} · ${reason}`);
    });
    return { ok: true };
  },
  /** Valor combinado com o cliente (psicanalista da matrícula ou administração). null = sem valor. */
  async setAgreedPrice(enrollmentId: string, cents: number | null, mode: "avulsa" | "mensal" = "avulsa", credits = 1): Promise<ActResult> {
    if (isReal()) return remote("/api/cobranca", { op: "valor", enrollmentId, cents, mode, credits }) as Promise<ActResult>;
    mutate((d) => {
      const en = d.enrollments.find((e) => e.id === enrollmentId);
      if (!en) return;
      en.agreedPriceCents = cents;
      en.agreedMode = cents === null ? "avulsa" : mode;
      en.agreedCredits = credits;
      audit(d, d.session?.name ?? "equipe", "valor_combinado", `${en.clientName}: ${cents === null ? "sem valor" : brl(cents)}`);
    });
    return { ok: true };
  },
  /** Envia o link de pagamento ao cliente por e-mail. */
  /** Libera consultas sem pagamento (psicanalista da matrícula ou administração). */
  async grantCredits(enrollmentId: string, n: number, reason: string): Promise<ActResult> {
    if (isReal()) return remote("/api/cobranca", { op: "credito", enrollmentId, delta: n, reason }) as Promise<ActResult>;
    mutate((d) => {
      const en = d.enrollments.find((e) => e.id === enrollmentId);
      if (!en) return;
      en.creditAdjust += n;
      if (en.status === "concluida" || en.status === "aguardando_pagamento") en.status = "ativa";
      audit(d, d.session?.name ?? "admin", "ajuste_creditos", `${en.clientName}: +${n} · ${reason || "liberação sem pagamento"}`);
    });
    return { ok: true };
  },
  async sendPaymentLink(enrollmentId: string): Promise<ActResult> {
    if (isReal()) return remote("/api/cobranca", { op: "enviar", enrollmentId }) as Promise<ActResult>;
    return { ok: true };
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
  async saveTrack(t: Track): Promise<Result> {
    load();
    if (state.session?.real) {
      const r = await writeTrack(t);
      if (!r.ok) return r;
    }
    mutate((d) => {
      const i = d.tracks.findIndex((x) => x.id === t.id);
      if (i >= 0) d.tracks[i] = t;
      audit(d, d.session?.name ?? "admin", "trilha_salva", t.name);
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
