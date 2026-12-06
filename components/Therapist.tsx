"use client";

import { useState } from "react";
import { Siren, Sparkles } from "lucide-react";
import { Gate } from "./Gate";
import { Questions } from "./Questions";
import { SessionRecords } from "./SessionRecords";
import { Anamnese } from "./Anamnese";
import { actions, apptsOf, useDB, useReady } from "@/lib/store";
import { fmtShort, parseLocal } from "@/lib/agenda";
import type { DB, Enrollment } from "@/lib/types";
import { PanelSkeleton } from "./Skeleton";

export function TherapistPanel() {
  const db = useDB();
  const ready = useReady();
  const [sel, setSel] = useState<string | null>(null);
  const s = db.session;

  if (!ready) return <PanelSkeleton label="Carregando a agenda" />;
  if (!s || (s.role !== "terapeuta" && s.role !== "admin"))
    return <Gate title="Área da psicanalista" text="Entre com a conta de psicanalista para ver sua agenda e seus pacientes." cta="Entrar" href="/entrar" />;

  const isAdmin = s.role === "admin";
  const mine = db.enrollments.filter((e) => (isAdmin || e.therapistId === s.therapistId) && e.status === "ativa");
  const myAppts = db.appointments
    .filter((a) => (isAdmin || a.therapistId === s.therapistId) && ["confirmado", "aguardando_aprovacao"].includes(a.status))
    .sort((a, b) => a.start.localeCompare(b.start));
  const alerts = db.alerts.filter((a) => !a.handled && mine.some((e) => e.id === a.enrollmentId));
  const current = mine.find((e) => e.id === sel);

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 md:py-12">
      <h1 className="text-[2.6rem] text-emerald md:text-5xl">{isAdmin ? "Atendimentos" : "Minha agenda"}</h1>
      <p className="mt-1 text-ink-soft">{s.name}</p>

      {alerts.length > 0 && (
        <ul className="mt-6 space-y-2" aria-label="Alertas de risco">
          {alerts.map((a) => {
            const en = db.enrollments.find((e) => e.id === a.enrollmentId)!;
            const chk = db.checkins.find((c) => c.id === a.checkinId);
            return (
              <li key={a.id} className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-danger/50 bg-[#fbeeee] p-4">
                <div className="flex gap-3">
                  <Siren size={22} className="mt-0.5 shrink-0 text-danger" aria-hidden />
                  <div>
                    <p className="font-semibold text-danger">Sinal de risco {a.messageId ? "em mensagem" : "no check-in"} de {en.clientName}</p>
                    <p className="mt-1 text-sm">“{a.messageId ? db.messages.find((m) => m.id === a.messageId)?.body : chk?.text || chk?.taskAnswer}”</p>
                    <p className="mt-1 text-xs text-ink-soft">A pessoa viu a tela de apoio com o CVV 188. Entre em contato.</p>
                  </div>
                </div>
                <button className="btn btn-sm bg-danger text-paper" onClick={() => actions.handleAlert(a.id)}>Marcar como atendido</button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-8 grid gap-10 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section aria-labelledby="ag">
          <h2 id="ag" className="text-3xl text-emerald">Próximos encontros</h2>
          <ul className="mt-4 divide-y divide-line border-y border-line">
            {myAppts.length === 0 && <li className="py-6 text-ink-soft">Nenhum encontro agendado.</li>}
            {myAppts.map((a) => {
              const en = db.enrollments.find((e) => e.id === a.enrollmentId)!;
              return (
                <li key={a.id} className="py-4">
                  <p className="tabular font-semibold">{fmtShort(a.start)}</p>
                  <p className="text-sm text-ink-soft">
                    {en.clientName}{en.partner && ` + ${en.partner.name}`} · encontro {a.sessionNo}
                    {a.status === "aguardando_aprovacao" && " · aguardando aprovação"}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button className="btn btn-ghost btn-sm text-emerald" onClick={() => setSel(en.id)}>Ver ficha</button>
                    {a.status === "confirmado" && (
                      <>
                        <button className="btn btn-primary btn-sm" disabled={parseLocal(a.start) > new Date()} title={parseLocal(a.start) > new Date() ? "Disponível a partir do horário do encontro" : undefined} onClick={() => actions.setAppointmentStatus(a.id, "realizado", s.name)}>Realizado</button>
                        <button className="btn btn-ghost btn-sm text-danger" disabled={parseLocal(a.start) > new Date()} onClick={() => actions.setAppointmentStatus(a.id, "falta", s.name)}>Falta</button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          <h2 className="mt-10 text-3xl text-emerald">Pacientes</h2>
          <ul className="mt-4 flex flex-wrap gap-2">
            {mine.map((e) => (
              <li key={e.id}>
                <button aria-pressed={sel === e.id} onClick={() => setSel(e.id)} className={`btn btn-sm ${sel === e.id ? "btn-primary" : "btn-ghost text-emerald"}`}>
                  {e.clientName}
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section aria-live="polite">
          {current ? <Patient key={current.id} en={current} db={db} author={s.name} /> : <p className="rounded-2xl border border-dashed border-line p-10 text-center text-ink-soft">Escolha um paciente para ver a ficha, o resumo e as notas.</p>}
        </section>
      </div>
    </div>
  );
}

/** Resumo pré-sessão (simulado). Na fase de IA, este texto virá do Gemini no servidor, com guardrails. */
function mockSummary(en: Enrollment, db: DB) {
  const chks = db.checkins.filter((c) => c.enrollmentId === en.id).slice(0, 3);
  const notes = db.notes.filter((n) => n.enrollmentId === en.id).slice(0, 1);
  if (!chks.length && !notes.length) return "Ainda não há check-ins nem notas para resumir.";
  const avg = chks.length ? (chks.reduce((s, c) => s + c.mood, 0) / chks.length).toFixed(1) : "—";
  return [
    `Humor médio nas últimas ${chks.length} semana(s): ${avg}/5.`,
    ...chks.map((c) => `Check-in (encontro ${c.sessionNo}): ${c.text || c.taskAnswer}`),
    ...notes.map((n) => `Nota anterior: ${n.text}`),
  ].join("\n");
}

function Patient({ en, db, author }: { en: Enrollment; db: DB; author: string }) {
  const program = db.programs.find((p) => p.id === en.programId)!;
  const appts = apptsOf(db, en.id);
  const done = appts.filter((a) => a.status === "realizado").length;
  const checkins = db.checkins.filter((c) => c.enrollmentId === en.id);
  const notes = db.notes.filter((n) => n.enrollmentId === en.id);
  const [text, setText] = useState("");
  const [showAi, setShowAi] = useState(false);
  const nextNo = Math.min(program.sessions.length, done + 1);

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-4xl text-emerald">{en.clientName}</h2>
        <p className="text-sm text-ink-soft">{program.name} · {done} de {program.sessions.length} encontros · {en.phone}</p>
        {en.partner && <p className="text-sm text-ink-soft">Parceiro(a): {en.partner.name}</p>}
      </div>

      {db.session?.real && <Anamnese enrollmentId={en.id} mode="equipe" />}

      <div className="rounded-2xl border border-gold/60 bg-gold-pale/50 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 text-2xl text-emerald"><Sparkles size={18} aria-hidden /> Resumo pré-sessão</h3>
          <button className="btn btn-ghost btn-sm text-emerald" onClick={() => setShowAi(!showAi)}>{showAi ? "Ocultar" : "Gerar resumo"}</button>
        </div>
        {showAi && (
          <>
            <p className="mt-3 whitespace-pre-line text-sm">{mockSummary(en, db)}</p>
            <p className="mt-3 text-xs text-gold-deep">Prévia sem IA: a integração com o Gemini entra na fase 6. O resumo é só para você e nunca vai ao cliente sem a sua revisão.</p>
          </>
        )}
        <p className="mt-3 text-sm"><strong>Tema do próximo encontro ({nextNo}):</strong> {program.sessions[nextNo - 1]?.theme}</p>
      </div>

      <section>
        <h3 className="text-2xl text-emerald">Check-ins</h3>
        <ul className="mt-3 space-y-3">
          {checkins.length === 0 && <li className="text-sm text-ink-soft">Nenhum check-in ainda.</li>}
          {checkins.slice(0, 5).map((c) => (
            <li key={c.id} className={`rounded-xl p-4 text-sm ${c.risk ? "border border-danger/50 bg-[#fbeeee]" : "bg-paper-deep/60"}`}>
              <p className="text-xs text-ink-soft">{new Date(c.createdAt).toLocaleDateString("pt-BR")} · semana {c.mood}/5 · {c.authorEmail}</p>
              <p className="mt-1">{c.text}</p>
              {c.taskAnswer && <p className="mt-1 text-ink-soft">Tarefa: {c.taskAnswer}</p>}
            </li>
          ))}
        </ul>
      </section>

      <Questions enrollmentId={en.id} memberEmail={en.clientEmail} as="terapeuta" />
      {en.partner && en.partner.status === "ativo" && <Questions enrollmentId={en.id} memberEmail={en.partner.email} as="terapeuta" />}

      {db.session?.real && (
        <SessionRecords
          enrollmentId={en.id}
          appointments={appts
            .filter((a) => ["confirmado", "realizado", "falta"].includes(a.status) && parseLocal(a.start) <= new Date())
            .map((a) => ({ id: a.id, sessionNo: a.sessionNo, start: a.start }))}
        />
      )}

      <section>
        <h3 className="text-2xl text-emerald">Notas clínicas (privadas)</h3>
        <form
          className="mt-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim()) return;
            actions.addNote(en.id, nextNo, text.trim());
            setText("");
          }}
        >
          <label htmlFor="nota" className="sr-only">Nova nota</label>
          <textarea id="nota" rows={3} className="field" placeholder={`Nota do encontro ${nextNo}`} value={text} onChange={(e) => setText(e.target.value)} />
          <button className="btn btn-primary btn-sm mt-2" disabled={!text.trim()}>Salvar nota</button>
        </form>
        <ul className="mt-4 space-y-3">
          {notes.map((n) => (
            <li key={n.id} className="rounded-xl bg-paper-deep/60 p-4 text-sm">
              <p className="text-xs text-ink-soft">Encontro {n.sessionNo} · {new Date(n.createdAt).toLocaleDateString("pt-BR")} · {author}</p>
              <p className="mt-1">{n.text}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
