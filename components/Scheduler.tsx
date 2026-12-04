"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { actions, apptsOf, creditsOf, useDB } from "@/lib/store";
import { addDays, daySlots, dateKey, dayReason, fmtShort, isBookable, startOfDay, withinFreeChange } from "@/lib/agenda";
import type { Enrollment } from "@/lib/types";

const DAYS = 28;

export function Scheduler({
  enrollment,
  rescheduleId,
  onClose,
}: {
  enrollment: Enrollment;
  /** Quando informado, remarca esse encontro (1 horário). */
  rescheduleId?: string;
  onClose: () => void;
}) {
  const db = useDB();
  const ref = useRef<HTMLDivElement>(null);
  const [now] = useState(() => new Date());
  const therapist = db.therapists.find((t) => t.id === enrollment.therapistId)!;
  const program = db.programs.find((p) => p.id === enrollment.programId)!;
  const mine = apptsOf(db, enrollment.id);
  const target = rescheduleId ? mine.find((a) => a.id === rescheduleId) : undefined;

  const unscheduled = program.sessions
    .map((s) => s.no)
    .filter((n) => !mine.some((a) => a.sessionNo === n && !["cancelado", "remarcado"].includes(a.status)));
  const credits = creditsOf(db, enrollment);
  const capacity = rescheduleId ? 1 : Math.max(0, Math.min(unscheduled.length, credits));

  const [picked, setPicked] = useState<string[]>([]);
  const [dayIdx, setDayIdx] = useState(0);
  const [done, setDone] = useState<null | "ok" | "aprovacao">(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const days = useMemo(() => {
    const start = startOfDay(now);
    return Array.from({ length: DAYS }, (_, i) => addDays(start, i)).filter(
      (d) =>
        !dayReason(d, db.holidays, therapist) &&
        daySlots(d, { settings: db.settings, holidays: db.holidays, appointments: [], therapist, now }).some((s) => isBookable(s.state)),
    );
  }, [now, db.holidays, db.settings, therapist]);
  const day = days[dayIdx] ?? days[0];

  const clientIds = db.enrollments.filter((e) => e.clientEmail === enrollment.clientEmail).map((e) => e.id);
  const slots = day
    ? daySlots(day, {
        settings: db.settings,
        holidays: db.holidays,
        appointments: db.appointments,
        therapist,
        now,
        extraBusy: picked,
        clientEnrollmentIds: clientIds,
        ignoreAppointmentId: rescheduleId,
      })
    : [];

  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  function toggle(iso: string) {
    setPicked((p) => {
      if (p.includes(iso)) return p.filter((x) => x !== iso);
      if (rescheduleId) return [iso];
      if (p.length >= capacity) return p;
      return [...p, iso];
    });
  }

  async function confirm() {
    const actor = db.session?.name ?? enrollment.clientName;
    setBusy(true);
    setErr("");
    const r = rescheduleId
      ? await actions.rescheduleAppointment(rescheduleId, picked[0], actor)
      : await actions.scheduleMany(enrollment.id, picked, actor);
    setBusy(false);
    if (!r.ok) {
      setErr(r.error ?? "Não foi possível confirmar.");
      setPicked([]);
      return;
    }
    setDone(r.result === "aprovacao" ? "aprovacao" : "ok");
  }

  const sortedPicks = [...picked].sort();
  const noOf = (i: number) => unscheduled[i];
  const outsideDeadline = target ? !withinFreeChange(target.start, now, db.settings) : false;
  const hasLate = sortedPicks.some((iso) => db.settings.lateSlotNeedsApproval && Number(iso.slice(11, 13)) >= db.settings.approvalFromHour);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-emerald-deep/60 backdrop-blur-sm sm:items-center sm:p-6" onClick={onClose}>
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sch-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[28px] bg-paper outline-none sm:rounded-[28px]"
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-5">
          <div>
            <h2 id="sch-title" className="text-[2rem] text-emerald">
              {rescheduleId ? `Remarcar o encontro ${target?.sessionNo}` : "Escolha seus horários"}
            </h2>
            {!done && (
              <p className="mt-1 text-sm text-ink-soft">
                Com {therapist.name}. {rescheduleId ? "Escolha um novo horário." : `Você pode marcar até ${capacity} encontro(s) agora.`}
              </p>
            )}
          </div>
          <button onClick={onClose} aria-label="Fechar" className="grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-paper-deep">
            <X size={22} />
          </button>
        </div>

        {done ? (
          <div className="px-6 py-14 text-center">
            <h3 className="text-4xl text-emerald">{done === "aprovacao" ? "Pedido enviado" : "Tudo confirmado"}</h3>
            <p className="mx-auto mt-3 max-w-sm text-ink-soft">
              {done === "aprovacao"
                ? "Como a remarcação está fora do prazo, a equipe vai analisar. Você recebe a resposta por e-mail e o encontro atual continua valendo até lá."
                : hasLate
                  ? "Os horários normais já estão confirmados, com o link do Meet no seu e-mail. Os horários a partir das 19h aguardam a confirmação da equipe."
                  : "Seus horários estão confirmados. O link do Google Meet foi enviado por e-mail e está na sua jornada."}
            </p>
            <button onClick={onClose} className="btn btn-primary mt-8">Voltar para a jornada</button>
          </div>
        ) : capacity === 0 ? (
          <div className="px-6 py-14 text-center text-ink-soft">Você não tem créditos disponíveis ou todos os encontros já estão marcados.</div>
        ) : (
          <>
            <div className="overflow-y-auto px-6 py-5">
              {outsideDeadline && (
                <p className="mb-4 rounded-xl bg-gold-pale px-4 py-3 text-sm text-gold-deep">
                  Este encontro está a menos de {db.settings.rescheduleDeadlineHours} horas. A remarcação vai para análise da equipe.
                </p>
              )}
              <p className="label">Dia</p>
              <div className="strip -mx-1 flex gap-2 overflow-x-auto px-1 pb-3" role="listbox" aria-label="Dias disponíveis">
                {days.map((d, i) => {
                  const hasPick = picked.some((p) => p.startsWith(dateKey(d)));
                  return (
                    <button
                      key={dateKey(d)}
                      role="option"
                      aria-selected={i === dayIdx}
                      onClick={() => setDayIdx(i)}
                      className={`relative flex h-[72px] w-[60px] shrink-0 flex-col items-center justify-center rounded-2xl border text-sm transition-colors ${i === dayIdx ? "border-emerald bg-emerald text-paper" : "border-line bg-[#fffdf8] hover:border-emerald"}`}
                    >
                      <span className="text-xs">{d.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "")}</span>
                      <span className="tabular font-display text-2xl leading-none">{d.getDate()}</span>
                      <span className="text-[0.65rem]">{d.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "")}</span>
                      {hasPick && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-gold" aria-label="Com horário escolhido" />}
                    </button>
                  );
                })}
              </div>

              <p className="label mt-3">Horário {day && <span className="font-normal text-ink-soft">· {day.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" })}</span>}</p>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {slots.map((s) => {
                  const sel = picked.includes(s.iso);
                  const ok = sel || isBookable(s.state);
                  const full = !sel && !rescheduleId && picked.length >= capacity;
                  return (
                    <button
                      key={s.iso}
                      disabled={!ok || (full && !sel)}
                      aria-pressed={sel}
                      onClick={() => toggle(s.iso)}
                      className={`tabular flex min-h-12 flex-col items-center justify-center rounded-xl border px-2 py-1.5 text-sm transition-colors ${
                        sel
                          ? "border-emerald bg-emerald text-paper"
                          : !ok
                            ? "cursor-not-allowed border-line/60 bg-paper-deep/50 text-ink-soft/60 line-through"
                            : s.state === "aprovacao"
                              ? "border-dashed border-gold-deep bg-gold-pale/60 hover:border-emerald"
                              : "border-line bg-[#fffdf8] hover:border-emerald"
                      } ${full && !sel && ok ? "opacity-50" : ""}`}
                    >
                      <span className="font-semibold">{String(s.hour).padStart(2, "0")}:00</span>
                      {s.state === "aprovacao" && !sel && <span className="text-[0.65rem] leading-none text-gold-deep">precisa de aprovação</span>}
                      {s.state === "ocupado" && !sel && <span className="text-[0.65rem] leading-none no-underline">ocupado</span>}
                    </button>
                  );
                })}
              </div>
              {slots.length === 0 && <p className="mt-3 text-sm text-ink-soft">Sem atendimento neste dia.</p>}
              <p className="mt-4 text-xs text-ink-soft">
                Atendimento de segunda a sexta, feriados bloqueados. Horários a partir das {db.settings.approvalFromHour}h passam por confirmação da equipe.
              </p>
            </div>

            <div className="border-t border-line bg-paper-deep/50 px-6 py-4">
              {sortedPicks.length > 0 && (
                <ul className="mb-3 flex flex-wrap gap-2 text-sm">
                  {sortedPicks.map((iso, i) => (
                    <li key={iso} className="flex items-center gap-2 rounded-full bg-emerald-soft py-1 pl-3 pr-1 text-emerald">
                      {rescheduleId ? "Novo horário" : `Encontro ${noOf(i)}`}: {fmtShort(iso)}
                      <button onClick={() => toggle(iso)} aria-label={`Remover ${fmtShort(iso)}`} className="grid h-7 w-7 place-items-center rounded-full hover:bg-emerald/10">
                        <X size={14} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {err && <p role="alert" className="mb-3 rounded-xl bg-[#fbeeee] px-4 py-3 text-sm text-danger">{err}</p>}
              <button className="btn btn-primary w-full" disabled={picked.length === 0 || busy} onClick={confirm}>
                {busy ? "Confirmando…" : rescheduleId ? (outsideDeadline ? "Pedir remarcação" : "Confirmar remarcação") : `Confirmar ${picked.length || ""} encontro${picked.length === 1 ? "" : "s"}`}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
