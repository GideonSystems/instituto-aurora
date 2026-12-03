import type { Appointment, Settings, Therapist } from "./types";

const pad = (n: number) => String(n).padStart(2, "0");

/** "YYYY-MM-DD" de uma data local. */
export const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** "YYYY-MM-DDTHH:mm" de uma data local. */
export const localISO = (d: Date) => `${dateKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const parseLocal = (iso: string) => {
  const [date, time = "00:00"] = iso.split("T");
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  return new Date(y, m - 1, d, hh, mm);
};
export const addDays = (d: Date, n: number) => {
  const c = new Date(d);
  c.setDate(c.getDate() + n);
  return c;
};
export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export type SlotState = "livre" | "aprovacao" | "ocupado" | "passado" | "antecedencia";
export interface Slot {
  iso: string;
  hour: number;
  state: SlotState;
}

export interface AgendaCtx {
  settings: Settings;
  holidays: string[];
  appointments: Appointment[];
  therapist: Therapist;
  now: Date;
  /** Horários que o próprio cliente já escolheu (ex.: carrinho de vários encontros). */
  extraBusy?: string[];
  /** Agendamentos do cliente em qualquer psicanalista, para evitar sobreposição. */
  clientEnrollmentIds?: string[];
  /** Ignora um agendamento (ao remarcar). */
  ignoreAppointmentId?: string;
}

const ACTIVE = new Set(["aguardando_aprovacao", "confirmado", "realizado", "falta"]);

export function isBusinessDay(d: Date, holidays: string[], t: Therapist) {
  const wd = d.getDay();
  if (!t.weekdays.includes(wd)) return false;
  return !holidays.includes(dateKey(d));
}

export function dayReason(d: Date, holidays: string[], t: Therapist): string | null {
  const wd = d.getDay();
  if (wd === 0 || wd === 6) return "Fim de semana";
  if (holidays.includes(dateKey(d))) return "Feriado";
  if (!t.weekdays.includes(wd)) return "Sem atendimento";
  return null;
}

export function daySlots(day: Date, ctx: AgendaCtx): Slot[] {
  const { settings, holidays, appointments, therapist, now } = ctx;
  if (!isBusinessDay(day, holidays, therapist)) return [];
  const first = Math.max(settings.startHour, therapist.startHour);
  const last = Math.min(settings.endHour, therapist.endHour);
  const busy = new Set(
    appointments
      .filter((a) => a.id !== ctx.ignoreAppointmentId && ACTIVE.has(a.status))
      .filter((a) => a.therapistId === therapist.id || ctx.clientEnrollmentIds?.includes(a.enrollmentId))
      .map((a) => a.start),
  );
  (ctx.extraBusy ?? []).forEach((x) => busy.add(x));
  const slots: Slot[] = [];
  for (let h = first; h <= last; h++) {
    const dt = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, 0);
    const iso = localISO(dt);
    let state: SlotState = "livre";
    const diffH = (dt.getTime() - now.getTime()) / 36e5;
    if (diffH <= 0) state = "passado";
    else if (diffH < settings.minAdvanceHours) state = "antecedencia";
    else if (busy.has(iso)) state = "ocupado";
    else if (settings.lateSlotNeedsApproval && h >= settings.approvalFromHour) state = "aprovacao";
    slots.push({ iso, hour: h, state });
  }
  return slots;
}

export const isBookable = (s: SlotState) => s === "livre" || s === "aprovacao";

/** Horas restantes até um agendamento (negativo se já passou). */
export const hoursUntil = (iso: string, now: Date) => (parseLocal(iso).getTime() - now.getTime()) / 36e5;

export const withinFreeChange = (iso: string, now: Date, settings: Settings) =>
  hoursUntil(iso, now) >= settings.rescheduleDeadlineHours;

/** Créditos: 8 (ou o total do programa) + ajustes − encontros que consomem crédito. */
export function creditsUsed(appts: Appointment[]) {
  return appts.filter((a) => ACTIVE.has(a.status)).length;
}
export function creditsAvailable(total: number, adjust: number, appts: Appointment[]) {
  return total + adjust - creditsUsed(appts);
}

export function newMeetUrl() {
  const part = (n: number) =>
    Array.from({ length: n }, () => "abcdefghijkmnpqrstuvwxyz"[Math.floor(Math.random() * 24)]).join("");
  return `https://meet.google.com/${part(3)}-${part(4)}-${part(3)}`;
}

const WD = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
export const weekdayName = (d: Date) => WD[d.getDay()];
export const fmtDay = (d: Date) =>
  d.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
export const fmtShort = (iso: string) => {
  const d = parseLocal(iso);
  return `${d.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "short" }).replace(".", "")} às ${pad(d.getHours())}h${pad(d.getMinutes()) === "00" ? "" : pad(d.getMinutes())}`;
};
