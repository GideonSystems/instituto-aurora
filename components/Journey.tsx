"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CalendarClock, CheckCircle2, Circle, Clock3, FileText, HeartHandshake, Phone, Video } from "lucide-react";
import { actions, apptsOf, creditsOf, enrollmentsFor, useDB, useReady } from "@/lib/store";
import { fmtShort, hoursUntil, withinFreeChange } from "@/lib/agenda";
import { validEmail } from "@/lib/format";
import { Scheduler } from "./Scheduler";
import { Questions } from "./Questions";
import { ClientSummaries } from "./SessionRecords";
import { Anamnese } from "./Anamnese";
import { deriveItems } from "@/lib/notifications";
import type { Appointment, Enrollment } from "@/lib/types";

function useNow(ms = 30_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export function Journey() {
  const db = useDB();
  const ready = useReady();
  const s = db.session;
  const [pick, setPick] = useState<string | null>(null);

  if (!ready) return <div className="mx-auto max-w-3xl px-5 py-24 text-center text-ink-soft">Carregando sua jornada…</div>;

  if (!s) {
    return (
      <Gate title="Entre para ver sua jornada" text="Use o e-mail da compra. Sem senha: enviamos um código." cta="Entrar" href="/entrar" />
    );
  }
  if (s.role !== "cliente") {
    return (
      <Gate
        title={s.role === "admin" ? "Você está no modo administração" : "Você está no modo psicanalista"}
        text="A jornada é a área do cliente. Use o painel para o seu trabalho ou entre com uma conta de cliente."
        cta={s.role === "admin" ? "Abrir painel" : "Abrir minha agenda"}
        href={s.role === "admin" ? "/admin" : "/terapeuta"}
      />
    );
  }

  const list = enrollmentsFor(db, s.email);
  if (!list.length) {
    return <Gate title="Nenhuma matrícula por aqui ainda" text="Escolha um programa para começar sua jornada." cta="Ver programas" href="/#programas" />;
  }
  const enr = list.find((e) => e.id === pick) ?? list.find((e) => e.status === "ativa") ?? list[0];
  return <EnrollmentJourney key={enr.id} enr={enr} all={list} onPick={setPick} />;
}

function Gate({ title, text, cta, href }: { title: string; text: string; cta: string; href: string }) {
  return (
    <section className="mx-auto max-w-lg px-5 py-24 text-center">
      <h1 className="text-5xl text-emerald">{title}</h1>
      <p className="mt-4 text-ink-soft">{text}</p>
      <Link href={href} className="btn btn-primary mt-8">{cta}</Link>
    </section>
  );
}

function EnrollmentJourney({ enr, all, onPick }: { enr: Enrollment; all: Enrollment[]; onPick: (id: string) => void }) {
  const db = useDB();
  const now = useNow();
  const program = db.programs.find((p) => p.id === enr.programId)!;
  const track = db.tracks.find((t) => t.id === program.trackId)!;
  const therapist = db.therapists.find((t) => t.id === enr.therapistId)!;
  const appts = apptsOf(db, enr.id);
  const [sched, setSched] = useState<{ reschedule?: string } | null>(null);
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [cancelErr, setCancelErr] = useState("");

  const activeOf = (no: number): Appointment | undefined =>
    appts.filter((a) => a.sessionNo === no && !["cancelado", "remarcado"].includes(a.status)).sort((a, b) => b.start.localeCompare(a.start))[0];

  const done = program.sessions.filter((x) => activeOf(x.no)?.status === "realizado").length;
  const credits = creditsOf(db, enr);
  const next = appts
    .filter((a) => ["confirmado", "aguardando_aprovacao"].includes(a.status))
    .sort((a, b) => a.start.localeCompare(b.start))[0];
  const nextSession = program.sessions.find((x) => !["realizado", "falta"].includes(activeOf(x.no)?.status ?? ""));

  if (enr.status === "aguardando_pagamento") {
    return (
      <section className="mx-auto max-w-lg px-5 py-24 text-center">
        <Clock3 size={44} className="mx-auto text-gold-deep" strokeWidth={1.3} aria-hidden />
        <h1 className="mt-5 text-5xl text-emerald">Aguardando a confirmação</h1>
        <p className="mt-4 text-ink-soft">
          Seu pagamento do {program.name} ainda está sendo conferido. Assim que a equipe confirmar, seus {enr.creditsTotal} encontros são liberados e você recebe um e-mail.
        </p>
      </section>
    );
  }

  const meetOpen = (a: Appointment) => {
    if (!now) return false;
    const h = hoursUntil(a.start, now);
    return a.status === "confirmado" && h <= 0.25 && h > -(program.sessionMinutes / 60 + 0.25);
  };

  return (
    <div className="mx-auto max-w-5xl px-5 py-8 md:py-12">
      {all.length > 1 && (
        <div className="mb-6 flex flex-wrap gap-2">
          {all.map((e) => (
            <button
              key={e.id}
              onClick={() => onPick(e.id)}
              aria-pressed={e.id === enr.id}
              className={`btn btn-sm ${e.id === enr.id ? "btn-primary" : "btn-ghost text-emerald"}`}
            >
              {db.programs.find((p) => p.id === e.programId)?.name}
            </button>
          ))}
        </div>
      )}

      <header className="rounded-[28px] p-7 text-paper md:p-10" style={{ background: track.accent }}>
        <p className="text-sm text-paper/80">{track.name}</p>
        <h1 className="mt-1 text-[2.8rem] md:text-6xl">{program.name}</h1>
        <div className="mt-6 flex flex-wrap items-end gap-x-10 gap-y-4">
          <div>
            <p className="tabular font-display text-5xl leading-none">
              {done}<span className="text-2xl text-paper/70"> de {program.sessions.length}</span>
            </p>
            <p className="mt-1 text-sm text-paper/80">encontros realizados</p>
          </div>
          <div>
            <p className="tabular font-display text-5xl leading-none">{credits}</p>
            <p className="mt-1 text-sm text-paper/80">créditos para agendar</p>
          </div>
          <p className="text-sm text-paper/85">Com {therapist.name}</p>
        </div>
        <div className="mt-6 h-1.5 overflow-hidden rounded-full bg-paper/20" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={program.sessions.length} aria-label="Progresso da jornada">
          <div className="h-full rounded-full bg-gold transition-[width] duration-700" style={{ width: `${(done / program.sessions.length) * 100}%` }} />
        </div>
      </header>

      <Pendencias />
      {db.session?.real && <div className="mt-8"><Anamnese enrollmentId={enr.id} mode="paciente" /></div>}

      <div className="mt-8 grid gap-8 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="space-y-8">
          {/* Próximo encontro */}
          <section aria-labelledby="prox">
            {next ? (
              <div className="rounded-[28px] border border-gold/70 bg-gold-pale/60 p-6">
                <h2 id="prox" className="text-3xl text-emerald">Próximo encontro</h2>
                <p className="mt-2 text-lg font-semibold">
                  {next.sessionNo}. {program.sessions.find((x) => x.no === next.sessionNo)?.theme}
                </p>
                <p className="tabular text-ink-soft">{fmtShort(next.start)}</p>
                {next.status === "aguardando_aprovacao" ? (
                  <p className="mt-4 rounded-xl bg-paper px-4 py-3 text-sm text-gold-deep">
                    Aguardando a confirmação da equipe (horário a partir das {db.settings.approvalFromHour}h). Você recebe o link do Meet por e-mail assim que for confirmado.
                  </p>
                ) : !next.meetUrl ? (
                  <p className="mt-4 rounded-xl bg-paper px-4 py-3 text-sm text-ink-soft">O link do Meet será enviado pela sua psicanalista antes do encontro.</p>
                ) : meetOpen(next) ? (
                  <a href={next.meetUrl} target="_blank" rel="noreferrer" className="btn btn-primary mt-5">
                    <Video size={18} aria-hidden /> Entrar no Meet
                  </a>
                ) : (
                  <div className="mt-5 flex flex-wrap items-center gap-3">
                    <button className="btn btn-primary" disabled>
                      <Video size={18} aria-hidden /> Entrar no Meet
                    </button>
                    <span className="text-sm text-ink-soft">O botão abre 15 minutos antes do início.</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-[28px] border border-line bg-paper-deep/60 p-6">
                <h2 id="prox" className="text-3xl text-emerald">Agende o próximo encontro</h2>
                <p className="mt-2 text-ink-soft">Você tem {credits} crédito(s). Escolha um ou vários horários de uma vez.</p>
                <button className="btn btn-primary mt-5" onClick={() => setSched({})} disabled={credits === 0}>
                  <CalendarClock size={18} aria-hidden /> Escolher horários
                </button>
              </div>
            )}
          </section>

          {/* Linha do tempo */}
          <section aria-labelledby="linha">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="linha" className="text-3xl text-emerald">Seus {program.sessions.length} encontros</h2>
              {credits > 0 && (
                <button className="btn btn-ghost btn-sm text-emerald" onClick={() => setSched({})}>
                  <CalendarClock size={16} aria-hidden /> Agendar vários
                </button>
              )}
            </div>
            <ol className="mt-5 border-l border-line">
              {program.sessions.map((sess) => {
                const a = activeOf(sess.no);
                const st = a?.status;
                const free = a && now ? withinFreeChange(a.start, now, db.settings) : true;
                return (
                  <li key={sess.no} className="relative pb-7 pl-8 last:pb-0">
                    <span className="absolute -left-[13px] top-0.5 grid h-6 w-6 place-items-center rounded-full bg-paper">
                      {st === "realizado" ? <CheckCircle2 size={22} className="text-ok" aria-hidden /> : st === "confirmado" || st === "aguardando_aprovacao" ? <CalendarClock size={20} className="text-gold-deep" aria-hidden /> : <Circle size={20} className="text-line" aria-hidden />}
                    </span>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-display text-[1.45rem] leading-tight text-emerald">
                          {sess.no}. {sess.theme}
                        </p>
                        <p className="tabular mt-0.5 text-sm text-ink-soft">
                          {st === "realizado" && `Realizado · ${fmtShort(a!.start)}`}
                          {st === "falta" && `Ausência registrada · ${fmtShort(a!.start)}`}
                          {st === "confirmado" && `Agendado · ${fmtShort(a!.start)}`}
                          {st === "aguardando_aprovacao" && `Aguardando confirmação · ${fmtShort(a!.start)}`}
                          {!st && "A agendar"}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {!st && credits > 0 && (
                          <button className="btn btn-primary btn-sm" onClick={() => setSched({})}>Agendar</button>
                        )}
                        {a && (st === "confirmado" || st === "aguardando_aprovacao") && (
                          <>
                            <button className="btn btn-ghost btn-sm text-emerald" onClick={() => setSched({ reschedule: a.id })}>Remarcar</button>
                            <button className="btn btn-ghost btn-sm text-danger" onClick={() => setCancelId(cancelId === a.id ? null : a.id)}>Cancelar</button>
                          </>
                        )}
                      </div>
                    </div>
                    {a && cancelId === a.id && (
                      <div className="mt-3 rounded-xl border border-line bg-paper-deep/60 p-4 text-sm">
                        {free ? (
                          <>
                            <p>Cancelar este encontro devolve 1 crédito para a sua jornada.</p>
                            {cancelErr && <p role="alert" className="mt-2 text-danger">{cancelErr}</p>}
                            <div className="mt-3 flex gap-2">
                              <button className="btn btn-sm bg-danger text-paper" onClick={async () => { const r = await actions.cancelAppointment(a.id, enr.clientName); if (r.ok) setCancelId(null); else setCancelErr(r.error ?? "Não foi possível cancelar."); }}>Cancelar encontro</button>
                              <button className="btn btn-ghost btn-sm" onClick={() => setCancelId(null)}>Manter</button>
                            </div>
                          </>
                        ) : (
                          <>
                            <p>Faltam menos de {db.settings.rescheduleDeadlineHours} horas, então o encontro não pode ser cancelado com devolução de crédito. Você pode pedir uma remarcação, que a equipe analisa.</p>
                            <div className="mt-3 flex gap-2">
                              <button className="btn btn-primary btn-sm" onClick={() => { setCancelId(null); setSched({ reschedule: a.id }); }}>Pedir remarcação</button>
                              <button className="btn btn-ghost btn-sm" onClick={() => setCancelId(null)}>Fechar</button>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>
        </div>

        <div className="space-y-8">
          {nextSession && <WeeklyTask enr={enr} sessionNo={nextSession.no} />}
          {db.session?.real && <ClientSummaries enrollmentId={enr.id} />}
          <Questions enrollmentId={enr.id} memberEmail={db.session!.email} as="cliente" therapistName={therapist.name} />
          {program.format === "casal" && <Partner enr={enr} />}
          <Materials program={program} />
          <section className="rounded-2xl border border-line p-5 text-sm text-ink-soft">
            <p className="flex items-center gap-2 font-semibold text-ink"><Phone size={16} aria-hidden /> Precisa de apoio agora?</p>
            <p className="mt-1">O CVV atende 24 horas, de graça, no <a className="font-semibold text-emerald underline underline-offset-4" href="tel:188">188</a>.</p>
          </section>
        </div>
      </div>

      {sched && <Scheduler enrollment={enr} rescheduleId={sched.reschedule} onClose={() => setSched(null)} />}
    </div>
  );
}

function Pendencias() {
  const db = useDB();
  const now = useNow();
  const pend = deriveItems(db, now).filter((i) => i.kind === "pendencia");
  if (!pend.length) return null;
  return (
    <section aria-labelledby="pend" className="mt-8 rounded-[28px] border border-gold/60 bg-gold-pale/40 p-6">
      <h2 id="pend" className="text-3xl text-emerald">Suas pendências</h2>
      <ul className="mt-3 divide-y divide-gold/30">
        {pend.map((i) => (
          <li key={i.id} className="py-3 text-sm">
            <p className="font-semibold text-emerald">{i.title}</p>
            <p className="text-ink-soft">{i.text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function WeeklyTask({ enr, sessionNo }: { enr: Enrollment; sessionNo: number }) {
  const db = useDB();
  const program = db.programs.find((p) => p.id === enr.programId)!;
  const sess = program.sessions.find((x) => x.no === sessionNo)!;
  const email = db.session!.email;
  const mine = db.checkins.filter((c) => c.enrollmentId === enr.id && c.authorEmail === email);
  const [mood, setMood] = useState<1 | 2 | 3 | 4 | 5 | 0>(0);
  const [text, setText] = useState("");
  const [answer, setAnswer] = useState("");
  const [saved, setSaved] = useState(false);
  const [risk, setRisk] = useState(false);
  const [err, setErr] = useState("");
  const moods = ["Muito difícil", "Difícil", "Mais ou menos", "Bem", "Muito bem"];

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!mood) return setErr("Escolha como foi a sua semana.");
    setErr("");
    const r = await actions.saveCheckin({ enrollmentId: enr.id, authorEmail: email, sessionNo, mood, text, taskAnswer: answer });
    if (!r.ok) return setErr(r.error ?? "Não foi possível enviar.");
    setSaved(true);
    setRisk(!!r.risk);
    setText("");
    setAnswer("");
    setMood(0);
  }

  return (
    <>
      <section className="rounded-[28px] bg-emerald p-6 text-paper">
        <h2 className="text-3xl">Tarefa até o encontro {sessionNo}</h2>
        <p className="mt-3 text-[1.02rem] leading-relaxed text-paper/90">{sess.task}</p>
      </section>

      <section aria-labelledby="chk" className="rounded-[28px] border border-line p-6">
        <h2 id="chk" className="text-3xl text-emerald">Check-in da semana</h2>
        <p className="mt-1 text-sm text-ink-soft">Só você e a(o) psicanalista leem. {db.programs.find((p) => p.id === enr.programId)?.format === "casal" && "O(a) parceiro(a) não vê."}</p>
        <form onSubmit={send} className="mt-5 space-y-4" noValidate>
          <fieldset>
            <legend className="label">Como foi a sua semana?</legend>
            <div className="grid grid-cols-5 gap-1.5">
              {moods.map((m, i) => (
                <label key={m} className={`flex min-h-14 cursor-pointer flex-col items-center justify-center rounded-xl border px-1 text-center text-[0.7rem] leading-tight transition-colors ${mood === i + 1 ? "border-emerald bg-emerald text-paper" : "border-line bg-[#fffdf8] hover:border-emerald"}`}>
                  <input type="radio" name="mood" className="sr-only" checked={mood === i + 1} onChange={() => setMood((i + 1) as 1)} />
                  <span className="font-display text-xl leading-none">{i + 1}</span>
                  {m}
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label htmlFor="ct" className="label">O que você quer contar?</label>
            <textarea id="ct" rows={3} className="field" value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <div>
            <label htmlFor="ta" className="label">Como foi a tarefa?</label>
            <textarea id="ta" rows={3} className="field" value={answer} onChange={(e) => setAnswer(e.target.value)} />
          </div>
          {err && <p role="alert" className="text-sm text-danger">{err}</p>}
          {saved && !risk && <p role="status" className="text-sm text-ok">Check-in enviado. Obrigada(o) por registrar.</p>}
          <button className="btn btn-primary w-full">Enviar check-in</button>
        </form>
        {mine.length > 0 && (
          <details className="mt-5 border-t border-line pt-3">
            <summary className="flex min-h-11 items-center text-sm font-semibold text-emerald">Meus check-ins ({mine.length})</summary>
            <ul className="mt-2 space-y-3 text-sm">
              {mine.slice(0, 5).map((c) => (
                <li key={c.id} className="rounded-xl bg-paper-deep/60 p-3">
                  <p className="text-xs text-ink-soft">Encontro {c.sessionNo} · semana {c.mood}/5 · {new Date(c.createdAt).toLocaleDateString("pt-BR")}</p>
                  <p className="mt-1">{c.text || "—"}</p>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      {risk && <SupportDialog onClose={() => setRisk(false)} />}
    </>
  );
}

function SupportDialog({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-emerald-deep/70 p-5" role="alertdialog" aria-modal="true" aria-labelledby="sup">
      <div className="max-w-md rounded-[28px] bg-paper p-8 text-center">
        <HeartHandshake size={44} className="mx-auto text-gold-deep" strokeWidth={1.3} aria-hidden />
        <h2 id="sup" className="mt-4 text-4xl text-emerald">Você não está sozinha(o)</h2>
        <p className="mt-3 text-ink-soft">
          O que você escreveu é importante. Sua(seu) psicanalista já foi avisada(o) e vai entrar em contato. Se estiver em risco agora, ligue para o CVV, 24 horas e gratuito, ou procure o pronto-atendimento mais próximo.
        </p>
        <a href="tel:188" className="btn btn-primary mt-6 w-full"><Phone size={18} aria-hidden /> Ligar para o CVV, 188</a>
        <button onClick={onClose} className="btn mt-2 w-full text-ink-soft">Fechar</button>
      </div>
    </div>
  );
}

function Partner({ enr }: { enr: Enrollment }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [err, setErr] = useState("");
  const isBuyer = useDB().session?.email === enr.clientEmail;

  if (enr.partner) {
    return (
      <section className="rounded-2xl border border-line p-5">
        <h2 className="text-2xl text-emerald">Seu(sua) parceiro(a)</h2>
        <p className="mt-2 text-sm">{enr.partner.name} · {enr.partner.email}</p>
        <p className="mt-1 text-sm text-ink-soft">{enr.partner.status === "ativo" ? "Já tem acesso à jornada." : "Convite enviado por e-mail. O acesso é liberado no primeiro login."}</p>
      </section>
    );
  }
  if (!isBuyer) return null;
  return (
    <section className="rounded-2xl border border-line p-5">
      <h2 className="text-2xl text-emerald">Convide seu(sua) parceiro(a)</h2>
      <p className="mt-1 text-sm text-ink-soft">Os dois acessam a jornada e recebem o link do Meet.</p>
      <form
        className="mt-4 space-y-3"
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim() || !validEmail(email)) return setErr("Informe o nome e um e-mail válido.");
          const r = await actions.invitePartner(enr.id, name.trim(), email);
          setErr(r.ok ? "" : (r.error ?? "Não foi possível enviar o convite."));
        }}
      >
        <div>
          <label htmlFor="pn" className="label">Nome</label>
          <input id="pn" className="field" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label htmlFor="pe" className="label">E-mail</label>
          <input id="pe" type="email" className="field" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
        <button className="btn btn-primary w-full">Enviar convite</button>
      </form>
    </section>
  );
}

function Materials({ program }: { program: { sessions: { no: number; material: string }[] } }) {
  const ready = program.sessions.filter((s) => s.material && !/a definir/i.test(s.material));
  if (!ready.length) return null;
  return (
    <section className="rounded-2xl border border-line p-5">
      <h2 className="text-2xl text-emerald">Materiais</h2>
      <ul className="mt-3 space-y-2 text-sm">
        {ready.map((s) => (
          <li key={s.no} className="flex items-center gap-3">
            <FileText size={16} className="shrink-0 text-gold-deep" aria-hidden />
            <span>Encontro {s.no}: {s.material}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

