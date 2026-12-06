"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  CalendarClock, Check, Clock3, FileText, HeartHandshake, LogOut, Phone, Sparkles, Sunrise, Video,
} from "lucide-react";
import { actions, apptsOf, creditsOf, enrollmentsFor, useDB, useReady } from "@/lib/store";
import { fmtShort, hoursUntil, parseLocal, startOfDay, withinFreeChange } from "@/lib/agenda";
import { validEmail } from "@/lib/format";
import { Scheduler } from "./Scheduler";
import { Questions } from "./Questions";
import { ClientSummaries } from "./SessionRecords";
import { Anamnese } from "./Anamnese";
import { NotificationBell } from "./NotificationBell";
import { Wordmark } from "./Logo";
import { deriveItems } from "@/lib/notifications";
import type { Appointment, Checkin, Enrollment, Program, Therapist } from "@/lib/types";
import { JourneySkeleton } from "./Skeleton";
import { MOODS } from "./mood";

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

  if (!ready) return <JourneySkeleton />;

  let body: ReactNode;
  let list: Enrollment[] = [];
  if (!s) {
    body = <Gate title="Entre para ver sua jornada" text="Use o e-mail da compra. Sem senha: enviamos um código." cta="Entrar" href="/entrar" />;
  } else if (s.role !== "cliente") {
    body = (
      <Gate
        title={s.role === "admin" ? "Você está no modo administração" : "Você está no modo psicanalista"}
        text="A jornada é a área do cliente. Use o painel para o seu trabalho ou entre com uma conta de cliente."
        cta={s.role === "admin" ? "Abrir painel" : "Abrir minha agenda"}
        href={s.role === "admin" ? "/admin" : "/terapeuta"}
      />
    );
  } else {
    list = enrollmentsFor(db, s.email);
    if (!list.length) body = <Gate title="Nenhuma matrícula por aqui ainda" text="Escolha um programa para começar sua jornada." cta="Ver programas" href="/#programas" />;
  }
  const enr = list.find((e) => e.id === pick) ?? list.find((e) => e.status === "ativa") ?? list[0];

  return (
    <div className="min-h-dvh bg-paper">
      <JourneyBar list={list} current={enr?.id} onPick={setPick} />
      {body ?? <EnrollmentJourney key={enr!.id} enr={enr!} />}
    </div>
  );
}

/** Barra do topo própria da área do cliente: marca, troca de programa, avisos e sair. */
function JourneyBar({ list, current, onPick }: { list: Enrollment[]; current?: string; onPick: (id: string) => void }) {
  const db = useDB();
  const router = useRouter();
  const s = db.session;
  async function signOut() {
    if (s?.real) await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    actions.logout();
    router.push("/");
  }
  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-paper/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
        <Link href="/" aria-label="Instituto Aurora — site" className="shrink-0"><Wordmark /></Link>
        {list.length > 1 && (
          <div className="ml-2 hidden min-w-0 md:block">
            <label htmlFor="jr-prog" className="sr-only">Programa</label>
            <select id="jr-prog" className="h-10 max-w-64 truncate rounded-full border border-line bg-paper px-4 text-sm font-medium text-emerald" value={current} onChange={(e) => onPick(e.target.value)}>
              {list.map((e) => <option key={e.id} value={e.id}>{db.programs.find((p) => p.id === e.programId)?.name}</option>)}
            </select>
          </div>
        )}
        {s && (
          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <NotificationBell />
            <span className="hidden max-w-40 truncate text-sm text-ink-soft sm:block">{s.name}</span>
            <button className="grid h-11 w-11 place-items-center rounded-full text-ink-soft hover:bg-paper-deep hover:text-emerald" onClick={signOut} aria-label="Sair da conta" title="Sair">
              <LogOut size={18} aria-hidden />
            </button>
          </div>
        )}
      </div>
      {list.length > 1 && (
        <div className="strip flex gap-2 overflow-x-auto px-4 pb-3 md:hidden">
          {list.map((e) => (
            <button key={e.id} onClick={() => onPick(e.id)} aria-pressed={e.id === current}
              className={`min-h-10 shrink-0 rounded-full border px-4 text-sm ${e.id === current ? "border-emerald bg-emerald text-paper" : "border-line text-emerald"}`}>
              {db.programs.find((p) => p.id === e.programId)?.name}
            </button>
          ))}
        </div>
      )}
    </header>
  );
}

function Gate({ title, text, cta, href }: { title: string; text: string; cta: string; href: string }) {
  return (
    <section className="mx-auto max-w-lg px-5 py-24 text-center">
      <Sunrise size={44} className="mx-auto text-gold-deep" strokeWidth={1.2} aria-hidden />
      <h1 className="mt-5 text-5xl text-emerald">{title}</h1>
      <p className="mt-4 text-ink-soft">{text}</p>
      <Link href={href} className="btn btn-primary mt-8">{cta}</Link>
    </section>
  );
}

function EnrollmentJourney({ enr }: { enr: Enrollment }) {
  const db = useDB();
  const now = useNow();
  const program = db.programs.find((p) => p.id === enr.programId)!;
  const track = db.tracks.find((t) => t.id === program.trackId);
  const therapist = db.therapists.find((t) => t.id === enr.therapistId)!;
  const appts = apptsOf(db, enr.id);
  const [sched, setSched] = useState<{ reschedule?: string } | null>(null);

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

  const first = (db.session?.name ?? enr.clientName).split(" ")[0];
  const hour = now.getHours();
  const hello = hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
  const avulso = program.slug.startsWith("atendimento-");
  const finished = !avulso && done === program.sessions.length;

  return (
    <>
      {/* Abertura: o caminho dos encontros desenhado como o arco do sol nascendo */}
      <section
        aria-labelledby="jr-title"
        className="relative overflow-hidden border-b border-line/70 text-ink"
        style={{ background: "radial-gradient(110% 62% at 50% 112%, #f7e7a6 0%, #f3edc8 22%, #dcebd5 52%, #eaf4e2 76%, #f6faf1 100%)" }}
      >
        <div className="mx-auto max-w-6xl px-5 pb-8 pt-8 sm:px-6 md:pt-12">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-ink-soft">{hello}, {first}.</p>
              <h1 id="jr-title" className="mt-1 text-[2.4rem] leading-[1.05] text-emerald md:text-6xl">{program.name}</h1>
              <p className="mt-2 text-sm text-ink-soft">{track?.name ? `${track.name} · ` : ""}com {therapist.name}</p>
            </div>
            <div className="flex gap-6 sm:text-right">
              <div>
                <p className="tabular font-display text-4xl leading-none text-gold-deep">{credits}</p>
                <p className="mt-1 text-sm text-ink-soft">crédito{credits === 1 ? "" : "s"} para agendar</p>
              </div>
            </div>
          </div>
          {!avulso && <SunArc program={program} activeOf={activeOf} done={done} />}
          <p className={`${avulso ? "mt-4" : "-mt-2"} text-center text-[0.95rem] text-ink`}>
            {avulso ? (credits > 0 ? `Você tem ${credits} consulta${credits === 1 ? "" : "s"} liberada${credits === 1 ? "" : "s"}. Cada agendamento usa 1 crédito.` : "Você não tem consultas liberadas no momento. Fale com a sua psicanalista.") : finished ? "Você concluiu todos os encontros. Que bom ter caminhado até aqui." : done === 0 ? "Sua jornada começa no primeiro encontro." : `Faltam ${program.sessions.length - done} encontro${program.sessions.length - done === 1 ? "" : "s"} para completar a jornada.`}
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-5 py-8 sm:px-6 md:py-10">
        <Pendencias />
        <div className="grid gap-6 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          <NextMeeting next={next} program={program} therapist={therapist} credits={credits} now={now} onSchedule={() => setSched({})} onReschedule={(id) => setSched({ reschedule: id })} />
          {nextSession ? <TaskCard program={program} sessionNo={nextSession.no} /> : <DoneCard />}
        </div>

        {db.session?.real && <div className="mt-8"><Anamnese enrollmentId={enr.id} mode="paciente" /></div>}

        <div className="mt-10 grid gap-10 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          <Path enr={enr} program={program} activeOf={activeOf} credits={credits} now={now} onSchedule={(id) => setSched(id ? { reschedule: id } : {})} />
          <div className="space-y-6">
            {nextSession && <Checkins enr={enr} sessionNo={nextSession.no} />}
            {db.session?.real && <ClientSummaries enrollmentId={enr.id} />}
            <Questions enrollmentId={enr.id} memberEmail={db.session!.email} as="cliente" therapistName={therapist.name} />
            {program.format === "casal" && <Partner enr={enr} />}
            <Materials program={program} />
            <section className="flex gap-3 rounded-[20px] bg-paper-deep/70 p-5 text-sm text-ink-soft">
              <Phone size={18} className="mt-0.5 shrink-0 text-emerald" aria-hidden />
              <p><span className="font-semibold text-ink">Precisa de apoio agora?</span> O CVV atende 24 horas, de graça, no <a className="-my-2 inline-block px-1 py-2 font-semibold text-emerald underline underline-offset-4" href="tel:188">188</a>.</p>
            </section>
          </div>
        </div>
      </div>

      {sched && <Scheduler enrollment={enr} rescheduleId={sched.reschedule} onClose={() => setSched(null)} />}
    </>
  );
}

/** Os encontros como pontos no arco do sol: o sol está no último encontro realizado. */
function SunArc({ program, activeOf, done }: { program: Program; activeOf: (no: number) => Appointment | undefined; done: number }) {
  const n = program.sessions.length;
  const W = 640, H = 300, cx = W / 2, cy = 288, r = 250;
  const ang = (i: number) => Math.PI * (0.94 - (0.88 * i) / Math.max(1, n - 1));
  const pt = (a: number) => ({ x: cx + r * Math.cos(a), y: cy - r * Math.sin(a) });
  const a0 = ang(0), aEnd = ang(n - 1);
  const sunA = done === 0 ? Math.PI * 0.985 : ang(done - 1);
  const p0 = pt(a0), pEnd = pt(aEnd), pSun = pt(sunA);
  const arc = (from: { x: number; y: number }, to: { x: number; y: number }) => `M ${from.x} ${from.y} A ${r} ${r} 0 0 1 ${to.x} ${to.y}`;

  return (
    <div className="relative mx-auto mt-4 max-w-3xl">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Progresso: ${done} de ${n} encontros realizados`}>
        <defs>
          <radialGradient id="sun-glow">
            <stop offset="0%" stopColor="#f5ebc6" stopOpacity="0.95" />
            <stop offset="35%" stopColor="#d4af37" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#d4af37" stopOpacity="0" />
          </radialGradient>
        </defs>
        {/* horizonte */}
        <line x1="0" y1={cy} x2={W} y2={cy} stroke="#21533d" strokeOpacity="0.14" />
        {/* caminho inteiro e caminho percorrido */}
        <path d={arc(p0, pEnd)} fill="none" stroke="#2f6b4f" strokeOpacity="0.35" strokeWidth="2.5" strokeDasharray="2 8" strokeLinecap="round" />
        {done > 1 && <path d={arc(p0, pSun)} pathLength={1} className="arc-draw" fill="none" stroke="#c39a24" strokeWidth="4" strokeLinecap="round" />}
        {/* o sol */}
        <g className="sun-rise" style={{ transformOrigin: `${pSun.x}px ${pSun.y}px`, transformBox: "view-box" }}>
          <circle cx={pSun.x} cy={pSun.y} r="54" fill="url(#sun-glow)" />
          <circle cx={pSun.x} cy={pSun.y} r="17" fill="#f0c84a" stroke="#fff6d6" strokeWidth="3" />
        </g>
        {program.sessions.map((s, i) => {
          const p = pt(ang(i));
          const st = activeOf(s.no)?.status;
          const isDone = st === "realizado";
          const booked = st === "confirmado" || st === "aguardando_aprovacao";
          return (
            <g key={s.no}>
              <title>{`Encontro ${s.no}: ${s.theme}${isDone ? " (realizado)" : booked ? " (agendado)" : ""}`}</title>
              <circle cx={p.x} cy={p.y} r="21" fill={isDone ? "#d4af37" : booked ? "#21533d" : "#f6faf1"} stroke={isDone ? "#a8841c" : booked ? "#d4af37" : "#9fbf8f"} strokeWidth="2.5" />
              <text x={p.x} y={p.y + 7} textAnchor="middle" fontSize="20" fontWeight="700" fill={isDone ? "#1c3a2d" : booked ? "#f7efcf" : "#476053"} fontFamily="var(--font-montserrat)">{s.no}</text>
            </g>
          );
        })}
        <text x={cx} y={cy - 70} textAnchor="middle" fill="#21533d" fontFamily="var(--font-cormorant)" fontSize="84" className="tabular">{done}<tspan fontSize="38" fill="#476053"> de {n}</tspan></text>
        <text x={cx} y={cy - 30} textAnchor="middle" fill="#476053" fontSize="24" fontFamily="var(--font-montserrat)">encontros realizados</text>
      </svg>
    </div>
  );
}

/** Próximo encontro: data em destaque, contagem regressiva e o botão do Meet. */
function NextMeeting({ next, program, therapist, credits, now, onSchedule, onReschedule }: {
  next?: Appointment; program: Program; therapist: Therapist; credits: number; now: Date; onSchedule: () => void; onReschedule: (id: string) => void;
}) {
  const db = useDB();
  if (!next) {
    return (
      <section aria-labelledby="prox" className="flex flex-col justify-between gap-5 rounded-[28px] border border-line bg-white/60 p-6 md:p-7">
        <div>
          <h2 id="prox" className="text-3xl text-emerald">Agende o próximo encontro</h2>
          <p className="mt-2 text-ink-soft">{credits > 0 ? `Você tem ${credits} crédito${credits === 1 ? "" : "s"}. Dá para escolher um ou vários horários de uma vez.` : "Você não tem créditos para agendar agora."}</p>
        </div>
        <button className="btn btn-primary self-start" onClick={onSchedule} disabled={credits === 0}>
          <CalendarClock size={18} aria-hidden /> Escolher horários
        </button>
      </section>
    );
  }
  const d = parseLocal(next.start);
  const h = hoursUntil(next.start, now);
  const live = next.status === "confirmado" && h <= 0.25 && h > -(program.sessionMinutes / 60 + 0.25);
  const days = Math.round((startOfDay(d).getTime() - startOfDay(now).getTime()) / 864e5);
  const time = next.start.slice(11, 16).replace(":", "h").replace("h00", "h");
  const when = h <= 0 && live ? "Acontecendo agora" : h > 0 && h < 1 ? `Começa em ${Math.max(1, Math.round(h * 60))} min` : days === 0 ? `Hoje, às ${time}` : days === 1 ? `Amanhã, às ${time}` : `Em ${days} dias`;
  const theme = program.sessions.find((x) => x.no === next.sessionNo)?.theme;

  return (
    <section aria-labelledby="prox" className="rounded-[28px] border border-gold/60 bg-gradient-to-br from-gold-pale/80 to-paper p-6 md:p-7">
      <div className="flex items-center justify-between gap-3">
        <h2 id="prox" className="text-3xl text-emerald">Próximo encontro</h2>
        <span className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold ${live ? "bg-emerald text-paper" : "bg-paper text-gold-deep"}`}>{when}</span>
      </div>
      <div className="mt-5 flex items-center gap-5">
        <div className="grid w-[5.5rem] shrink-0 overflow-hidden rounded-2xl bg-emerald text-center text-paper shadow-[0_12px_30px_-14px_rgba(6,28,22,.7)]">
          <span className="bg-gold py-1 text-xs font-semibold capitalize text-emerald-deep">{d.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "")}</span>
          <span className="tabular py-1 font-display text-5xl leading-none">{d.getDate()}</span>
          <span className="pb-2 text-xs capitalize text-paper/75">{d.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "")} · {time}</span>
        </div>
        <div className="min-w-0">
          <p className="text-sm text-ink-soft">{program.slug.startsWith("atendimento-") ? `Consulta ${next.sessionNo}` : `Encontro ${next.sessionNo} de ${program.sessions.length}`}</p>
          <p className="font-display text-[1.7rem] leading-tight text-emerald">{theme}</p>
          <p className="mt-1 text-sm text-ink-soft">com {therapist.name} · {program.sessionMinutes} min, on-line</p>
        </div>
      </div>
      <div className="mt-6">
        {next.status === "aguardando_aprovacao" ? (
          <p className="rounded-xl bg-paper px-4 py-3 text-sm text-gold-deep">
            Aguardando a confirmação da equipe (horário a partir das {db.settings.approvalFromHour}h). Você recebe o link do Meet por e-mail assim que for confirmado.
          </p>
        ) : !next.meetUrl ? (
          <p className="rounded-xl bg-paper px-4 py-3 text-sm text-ink-soft">O link do Meet será enviado pela sua psicanalista antes do encontro.</p>
        ) : live ? (
          <a href={next.meetUrl} target="_blank" rel="noreferrer" className="btn btn-primary cta-pulse w-full sm:w-auto"><Video size={18} aria-hidden /> Entrar no Meet</a>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <button className="btn btn-primary" disabled><Video size={18} aria-hidden /> Entrar no Meet</button>
            <span className="text-sm text-ink-soft">O botão abre 15 minutos antes do início.</span>
          </div>
        )}
        <button className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-emerald underline-offset-4 hover:underline" onClick={() => onReschedule(next.id)}>Remarcar este encontro</button>
      </div>
    </section>
  );
}

function TaskCard({ program, sessionNo }: { program: Program; sessionNo: number }) {
  const sess = program.sessions.find((x) => x.no === sessionNo)!;
  return (
    <section aria-labelledby="tarefa" className="relative overflow-hidden rounded-[28px] bg-emerald p-6 text-paper md:p-7">
      <Sparkles aria-hidden size={120} strokeWidth={0.8} className="absolute -right-6 -top-6 text-gold/15" />
      <p className="flex items-center gap-2 text-sm text-gold"><Sparkles size={16} aria-hidden /> Para levar até o encontro {sessionNo}</p>
      <h2 id="tarefa" className="mt-3 text-3xl">{sess.theme}</h2>
      <p className="mt-3 text-[1.05rem] leading-relaxed text-paper/90">{sess.task}</p>
    </section>
  );
}

function DoneCard() {
  return (
    <section className="rounded-[28px] bg-emerald p-6 text-paper md:p-7">
      <Sunrise size={40} strokeWidth={1.2} className="text-gold" aria-hidden />
      <h2 className="mt-3 text-3xl">Jornada concluída</h2>
      <p className="mt-2 text-paper/85">Seus registros continuam aqui para você reler quando quiser.</p>
    </section>
  );
}

/** O caminho completo, encontro por encontro, com agendar, remarcar e cancelar. */
function Path({ enr, program, activeOf, credits, now, onSchedule }: {
  enr: Enrollment; program: Program; activeOf: (no: number) => Appointment | undefined; credits: number; now: Date; onSchedule: (rescheduleId?: string) => void;
}) {
  const db = useDB();
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [cancelErr, setCancelErr] = useState("");
  const firstOpen = program.sessions.find((s) => !activeOf(s.no))?.no;
  // Atendimento avulso: o modelo tem muitas consultas; mostra as que já têm data e as que o saldo de créditos permite agendar.
  const avulso = program.slug.startsWith("atendimento-");
  const apptNos = new Set(apptsOf(db, enr.id).map((a) => a.sessionNo));
  const sessions = avulso ? program.sessions.filter((s) => apptNos.has(s.no) || (firstOpen !== undefined && s.no >= firstOpen && s.no < firstOpen + Math.max(credits, 1))) : program.sessions;

  return (
    <section aria-labelledby="linha">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="linha" className="text-[2.2rem] leading-tight text-emerald">Seu caminho</h2>
        {credits > 0 && (
          <button className="btn btn-ghost btn-sm text-emerald" onClick={() => onSchedule()}>
            <CalendarClock size={16} aria-hidden /> Agendar vários
          </button>
        )}
      </div>
      <ol className="relative mt-6">
        {sessions.map((sess, i) => {
          const a = activeOf(sess.no);
          const st = a?.status;
          const isDone = st === "realizado";
          const booked = st === "confirmado" || st === "aguardando_aprovacao";
          const free = a ? withinFreeChange(a.start, now, db.settings) : true;
          const last = i === sessions.length - 1;
          return (
            <li key={sess.no} className="relative flex gap-4 pb-4 last:pb-0">
              {!last && <span aria-hidden className={`absolute left-[1.35rem] top-12 bottom-0 w-0.5 ${isDone ? "bg-gold" : "bg-line"}`} />}
              <span aria-hidden className={`relative z-10 grid h-11 w-11 shrink-0 place-items-center rounded-full font-display text-xl ${isDone ? "bg-gold text-emerald-deep" : booked ? "bg-emerald text-paper ring-4 ring-gold/40" : sess.no === firstOpen ? "border-2 border-dashed border-emerald-lift bg-paper text-emerald" : "border border-line bg-paper text-ink-soft"}`}>
                {isDone ? <Check size={20} strokeWidth={2.5} /> : sess.no}
              </span>
              <div className={`min-w-0 flex-1 rounded-[20px] border p-4 transition-colors ${booked ? "border-gold/60 bg-gold-pale/40" : isDone ? "border-transparent bg-paper-deep/50" : "border-line bg-white/50"}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs text-ink-soft">Encontro {sess.no}</p>
                    <p className={`font-display text-[1.45rem] leading-tight ${isDone ? "text-emerald/80" : "text-emerald"}`}>{sess.theme}</p>
                    <p className="tabular mt-1 text-sm text-ink-soft">
                      {st === "realizado" && `Realizado em ${fmtShort(a!.start)}`}
                      {st === "falta" && `Ausência registrada · ${fmtShort(a!.start)}`}
                      {st === "confirmado" && `Agendado para ${fmtShort(a!.start)}`}
                      {st === "aguardando_aprovacao" && `Aguardando confirmação · ${fmtShort(a!.start)}`}
                      {!st && "Ainda sem data"}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {!st && credits > 0 && sess.no === firstOpen && <button className="btn btn-primary btn-sm" onClick={() => onSchedule()}>Agendar</button>}
                    {a && booked && (
                      <>
                        <button className="btn btn-ghost btn-sm text-emerald" onClick={() => onSchedule(a.id)}>Remarcar</button>
                        <button className="btn btn-ghost btn-sm text-danger" onClick={() => setCancelId(cancelId === a.id ? null : a.id)}>Cancelar</button>
                      </>
                    )}
                  </div>
                </div>
                {a && cancelId === a.id && (
                  <div className="mt-3 rounded-xl border border-line bg-paper p-4 text-sm">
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
                          <button className="btn btn-primary btn-sm" onClick={() => { setCancelId(null); onSchedule(a.id); }}>Pedir remarcação</button>
                          <button className="btn btn-ghost btn-sm" onClick={() => setCancelId(null)}>Fechar</button>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Pendencias() {
  const db = useDB();
  const now = useNow();
  const pend = deriveItems(db, now).filter((i) => i.kind === "pendencia");
  if (!pend.length) return null;
  return (
    <section aria-labelledby="pend" className="mb-6 rounded-[28px] border border-gold/60 bg-gold-pale/40 p-6">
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

/** Check-in da semana com a escala do clima, e o histórico de como as semanas foram. */
function Checkins({ enr, sessionNo }: { enr: Enrollment; sessionNo: number }) {
  const db = useDB();
  const program = db.programs.find((p) => p.id === enr.programId)!;
  const email = db.session!.email;
  const mine = db.checkins.filter((c) => c.enrollmentId === enr.id && c.authorEmail === email).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const [mood, setMood] = useState<1 | 2 | 3 | 4 | 5 | 0>(0);
  const [text, setText] = useState("");
  const [answer, setAnswer] = useState("");
  const [saved, setSaved] = useState(false);
  const [risk, setRisk] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!mood) return setErr("Escolha como foi a sua semana.");
    setErr("");
    setBusy(true);
    const r = await actions.saveCheckin({ enrollmentId: enr.id, authorEmail: email, sessionNo, mood, text, taskAnswer: answer });
    setBusy(false);
    if (!r.ok) return setErr(r.error ?? "Não foi possível enviar.");
    setSaved(true);
    setRisk(!!r.risk);
    setText("");
    setAnswer("");
    setMood(0);
  }

  return (
    <>
      <section aria-labelledby="chk" className="rounded-[28px] border border-line bg-white/60 p-6">
        <h2 id="chk" className="text-3xl text-emerald">Como está o seu clima?</h2>
        <p className="mt-1 text-sm text-ink-soft">Check-in da semana. Só você e a(o) psicanalista leem.{program.format === "casal" && " O(a) parceiro(a) não vê."}</p>
        <form onSubmit={send} className="mt-5 space-y-4" noValidate>
          <fieldset>
            <legend className="sr-only">Como foi a sua semana?</legend>
            <div className="grid grid-cols-5 gap-1.5">
              {MOODS.map((m, i) => {
                const on = mood === i + 1;
                const Icon = m.icon;
                return (
                  <label key={m.label} className={`flex min-h-[5.5rem] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border px-1 text-center text-[0.8rem] leading-tight transition-all has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-gold ${on ? "-translate-y-0.5 border-emerald bg-emerald text-paper shadow-[0_10px_24px_-12px_rgba(6,28,22,.7)]" : "border-line bg-[#fffdf8] hover:border-emerald-lift"}`}>
                    <input type="radio" name="mood" className="sr-only" checked={on} onChange={() => setMood((i + 1) as 1)} />
                    <Icon size={28} strokeWidth={1.6} aria-hidden style={{ color: on ? "#f5ebc6" : m.color }} />
                    {m.label}
                  </label>
                );
              })}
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
          <button className="btn btn-primary w-full" disabled={busy}>{busy ? "Enviando…" : "Enviar check-in"}</button>
        </form>
        {mine.length > 0 && <MoodHistory list={mine} />}
      </section>
      {risk && <SupportDialog onClose={() => setRisk(false)} />}
    </>
  );
}

function MoodHistory({ list }: { list: Checkin[] }) {
  const last = list.slice(-8);
  const [open, setOpen] = useState<string | null>(null);
  const sel = last.find((c) => c.id === open);
  return (
    <div className="mt-6 border-t border-line pt-5">
      <p className="text-sm font-semibold text-emerald">Suas últimas semanas</p>
      <div className="mt-3 flex items-end gap-2">
        {last.map((c) => {
          const m = MOODS[c.mood - 1];
          const Icon = m.icon;
          return (
            <button key={c.id} onClick={() => setOpen(open === c.id ? null : c.id)} aria-pressed={open === c.id}
              aria-label={`Encontro ${c.sessionNo}, ${new Date(c.createdAt).toLocaleDateString("pt-BR")}: ${m.label}`}
              className="flex flex-1 flex-col items-center gap-1.5 rounded-xl py-1 hover:bg-paper-deep/60">
              <Icon size={18} strokeWidth={1.8} style={{ color: m.color }} aria-hidden />
              <span className="w-full max-w-7 rounded-t-md" style={{ height: `${c.mood * 12}px`, background: m.color, opacity: open && open !== c.id ? 0.35 : 0.9 }} />
              <span className="tabular text-[0.7rem] text-ink-soft">E{c.sessionNo}</span>
            </button>
          );
        })}
      </div>
      {sel && (
        <div className="mt-3 rounded-xl bg-paper-deep/60 p-3 text-sm">
          <p className="text-xs text-ink-soft">Encontro {sel.sessionNo} · {MOODS[sel.mood - 1].label} · {new Date(sel.createdAt).toLocaleDateString("pt-BR")}</p>
          <p className="mt-1">{sel.text || "Sem comentário."}</p>
          {sel.taskAnswer && <p className="mt-1 text-ink-soft">Tarefa: {sel.taskAnswer}</p>}
        </div>
      )}
    </div>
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
      <section className="rounded-[20px] border border-line bg-white/50 p-5">
        <h2 className="text-2xl text-emerald">Seu(sua) parceiro(a)</h2>
        <p className="mt-2 text-sm">{enr.partner.name} · {enr.partner.email}</p>
        <p className="mt-1 text-sm text-ink-soft">{enr.partner.status === "ativo" ? "Já tem acesso à jornada." : "Convite enviado por e-mail. O acesso é liberado no primeiro login."}</p>
      </section>
    );
  }
  if (!isBuyer) return null;
  return (
    <section className="rounded-[20px] border border-line bg-white/50 p-5">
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
    <section className="rounded-[20px] border border-line bg-white/50 p-5">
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
