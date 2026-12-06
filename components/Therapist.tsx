"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  CalendarDays, Check, ChevronRight, ExternalLink, LayoutDashboard, LogOut, Menu, MessageCircle, NotebookPen, Search, Siren, Sparkles, Sun, UserRound, Video, X,
} from "lucide-react";
import { Gate } from "./Gate";
import { Mark } from "./Logo";
import { NotificationBell } from "./NotificationBell";
import { Questions } from "./Questions";
import { SessionRecords } from "./SessionRecords";
import { Anamnese } from "./Anamnese";
import { MOODS } from "./mood";
import { actions, apptsOf, useDB, useReady } from "@/lib/store";
import { addDays, dateKey, fmtShort, hoursUntil, parseLocal, startOfDay } from "@/lib/agenda";
import type { Appointment, DB, Enrollment } from "@/lib/types";
import { PanelSkeleton } from "./Skeleton";
import { ValorCombinado } from "./ValorCombinado";

/* ———————————————————————— Endereços: /terapeuta (hoje) e /terapeuta/paciente/<id> ———————————————————————— */

const patientHref = (id: string) => `/terapeuta/paciente/${id}`;

function useRoute(): [string | null, (id: string | null) => void] {
  const path = usePathname() ?? "/terapeuta";
  const [, , kind, id] = path.split("/");
  const sel = kind === "paciente" && id ? decodeURIComponent(id) : null;
  const go = (next: string | null) => {
    const url = next ? patientHref(next) : "/terapeuta";
    if (location.pathname !== url) history.pushState(null, "", url);
    document.getElementById("t-conteudo")?.focus({ preventScroll: true });
    scrollTo({ top: 0 });
  };
  return [sel, go];
}

function useNow(ms = 60_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

const hhmm = (iso: string) => iso.slice(11, 16).replace(":", "h");
/** Primeiro nome, sem o título ("Psi. Paula Cardoso" → "Paula"). */
const firstName = (n: string) => n.trim().replace(/^(psi|dra?)\.?\s+/i, "").split(/\s+/)[0] ?? n;

function Initials({ name, size = "h-9 w-9 text-sm", tone = "bg-emerald-soft text-emerald" }: { name: string; size?: string; tone?: string }) {
  const ini = name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
  return <span aria-hidden className={`grid shrink-0 place-items-center rounded-full font-semibold ${tone} ${size}`}>{ini}</span>;
}

/* ———————————————————————— Estrutura ———————————————————————— */

export function TherapistPanel() {
  const db = useDB();
  const ready = useReady();
  const [sel, go] = useRoute();
  const [menu, setMenu] = useState(false);
  const s = db.session;

  if (!ready) return <PanelSkeleton label="Carregando a agenda" />;
  if (!s || (s.role !== "terapeuta" && s.role !== "admin"))
    return <Gate title="Área da psicanalista" text="Entre com a conta de psicanalista para ver sua agenda e seus pacientes." cta="Entrar" href="/entrar" />;

  const isAdmin = s.role === "admin";
  const mine = db.enrollments.filter((e) => (isAdmin || e.therapistId === s.therapistId) && e.status === "ativa");
  const current = sel ? mine.find((e) => e.id === sel) : undefined;
  const open = (id: string | null) => { setMenu(false); go(id); };

  return (
    <div className="min-h-dvh bg-paper lg:grid lg:grid-cols-[17rem_minmax(0,1fr)]">
      <aside className="hidden lg:block">
        <div className="sticky top-0 h-dvh"><Sidebar mine={mine} sel={sel} open={open} /></div>
      </aside>
      {menu && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Pacientes">
          <button className="absolute inset-0 bg-emerald-deep/60" aria-label="Fechar menu" onClick={() => setMenu(false)} />
          <div className="absolute inset-y-0 left-0 w-80 max-w-[88vw] shadow-2xl"><Sidebar mine={mine} sel={sel} open={open} onClose={() => setMenu(false)} /></div>
        </div>
      )}

      <div className="min-w-0">
        <header className="sticky top-0 z-30 border-b border-line bg-paper/95 backdrop-blur">
          <div className="flex h-16 items-center gap-3 px-4 md:px-8">
            <button className="grid h-11 w-11 place-items-center rounded-xl text-emerald hover:bg-paper-deep lg:hidden" aria-label="Abrir pacientes" onClick={() => setMenu(true)}>
              <Menu size={22} aria-hidden />
            </button>
            {current ? (
              <nav aria-label="Caminho" className="flex min-w-0 items-center gap-1.5 text-sm">
                <Link href="/terapeuta" onClick={(e) => { e.preventDefault(); open(null); }} className="shrink-0 text-ink-soft hover:text-emerald">Hoje</Link>
                <ChevronRight size={14} className="shrink-0 text-ink-soft" aria-hidden />
                <span className="truncate font-semibold text-emerald" aria-current="page">{current.clientName}</span>
              </nav>
            ) : (
              <h1 className="truncate whitespace-nowrap font-display text-[1.6rem] leading-none text-emerald md:text-[1.9rem]">{isAdmin ? "Atendimentos" : "Minha agenda"}</h1>
            )}
            <div className="ml-auto"><NotificationBell /></div>
          </div>
        </header>
        <div id="t-conteudo" tabIndex={-1} className="mx-auto max-w-[72rem] px-4 py-6 outline-none md:px-8 md:py-8">
          {sel && !current ? (
            <p className="rounded-2xl border border-dashed border-line p-10 text-center text-ink-soft">Paciente não encontrado entre as matrículas ativas. <Link className="font-semibold text-emerald underline" href="/terapeuta" onClick={(e) => { e.preventDefault(); open(null); }}>Voltar para hoje</Link></p>
          ) : current ? (
            <Patient key={current.id} en={current} />
          ) : (
            <Today mine={mine} open={open} />
          )}
        </div>
      </div>
    </div>
  );
}

function Sidebar({ mine, sel, open, onClose }: { mine: Enrollment[]; sel: string | null; open: (id: string | null) => void; onClose?: () => void }) {
  const db = useDB();
  const router = useRouter();
  const [q, setQ] = useState("");
  const s = db.session!;
  const norm = (x: string) => x.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const list = mine.filter((e) => !q.trim() || norm(`${e.clientName} ${e.partner?.name ?? ""}`).includes(norm(q.trim())));
  async function signOut() {
    if (s.real) await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    actions.logout();
    router.push("/entrar");
  }
  return (
    <nav aria-label="Pacientes" className="flex h-full flex-col bg-emerald-deep text-paper">
      <div className="flex h-16 items-center gap-3 px-5">
        <Mark className="h-8 w-8" tone="gold" />
        <div className="leading-tight">
          <p className="font-display text-xl">Instituto Aurora</p>
          <p className="text-xs text-paper/60">Consultório</p>
        </div>
        {onClose && (
          <button className="ml-auto grid h-11 w-11 place-items-center rounded-xl hover:bg-paper/10" aria-label="Fechar menu" onClick={onClose}><X size={20} aria-hidden /></button>
        )}
      </div>

      <div className="px-3 pt-3">
        <Link href="/terapeuta" onClick={(e) => { e.preventDefault(); open(null); }} aria-current={!sel ? "page" : undefined}
          className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-[0.92rem] ${!sel ? "bg-paper font-semibold text-emerald" : "text-paper/80 hover:bg-paper/10"}`}>
          <Sun size={18} aria-hidden className={!sel ? "text-emerald" : "text-gold/90"} /> Hoje
        </Link>
      </div>

      <div className="mt-5 px-5">
        <p className="text-xs text-paper/60">Pacientes ativos <span className="tabular">({mine.length})</span></p>
        {mine.length > 6 && (
          <div className="relative mt-2">
            <Search size={15} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-paper/50" />
            <label htmlFor="t-busca" className="sr-only">Buscar paciente</label>
            <input id="t-busca" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar paciente"
              className="h-10 w-full rounded-full border border-paper/15 bg-paper/5 pl-9 pr-3 text-sm text-paper placeholder:text-paper/45 outline-none focus:border-gold" />
          </div>
        )}
      </div>
      <ul className="mt-2 flex-1 space-y-0.5 overflow-y-auto px-3 pb-3">
        {list.map((e) => {
          const on = sel === e.id;
          const alert = db.alerts.some((a) => a.enrollmentId === e.id && !a.handled);
          const last = db.checkins.filter((c) => c.enrollmentId === e.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
          const Mood = last ? MOODS[last.mood - 1] : null;
          const program = db.programs.find((p) => p.id === e.programId);
          const done = apptsOf(db, e.id).filter((a) => a.status === "realizado").length;
          return (
            <li key={e.id}>
              <a href={patientHref(e.id)} onClick={(ev) => { ev.preventDefault(); open(e.id); }} aria-current={on ? "page" : undefined}
                className={`flex min-h-14 items-center gap-3 rounded-xl px-3 py-2 ${on ? "bg-paper text-emerald" : "text-paper/85 hover:bg-paper/10"}`}>
                <span className="relative">
                  <Initials name={e.clientName} tone={on ? "bg-emerald text-paper" : "bg-paper/10 text-paper"} />
                  {alert && <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-emerald-deep bg-danger" />}
                </span>
                <span className="min-w-0 flex-1 leading-tight">
                  <span className={`block truncate text-sm ${on ? "font-semibold" : ""}`}>{e.clientName}</span>
                  <span className={`block truncate text-xs ${on ? "text-ink-soft" : "text-paper/55"}`}>{program?.name} · {program?.slug.startsWith("atendimento-") ? `${done} realizadas` : `${done}/${program?.sessions.length}`}</span>
                </span>
                {alert ? <span className="sr-only">Alerta de risco</span> : Mood && <Mood.icon size={17} aria-label={`Última semana: ${Mood.label}`} style={{ color: on ? Mood.color : "#f5ebc6" }} />}
              </a>
            </li>
          );
        })}
        {list.length === 0 && <li className="px-3 py-4 text-sm text-paper/60">{mine.length ? "Nenhum paciente com esse nome." : "Nenhum paciente ativo ainda."}</li>}
      </ul>

      <div className="border-t border-paper/10 p-3 text-sm">
        <a href={process.env.NEXT_PUBLIC_DESK_URL || "https://desk.centralaurora.com.br"} target="_blank" rel="noopener" className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-paper/80 hover:bg-paper/10 hover:text-paper">
          <MessageCircle size={17} aria-hidden className="text-gold/90" /> Desk Aurora (WhatsApp)
        </a>
        {s.role === "admin" && (
          <Link href="/admin" className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-paper/80 hover:bg-paper/10 hover:text-paper">
            <LayoutDashboard size={17} aria-hidden className="text-gold/90" /> Painel de gestão
          </Link>
        )}
        <a href="/" target="_blank" rel="noopener" className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-paper/80 hover:bg-paper/10 hover:text-paper">
          <ExternalLink size={17} aria-hidden className="text-gold/90" /> Ver o site
        </a>
        <div className="mt-2 flex items-center gap-3 rounded-xl bg-paper/5 px-3 py-2.5">
          <Initials name={s.name} tone="bg-gold text-emerald-deep" />
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate font-semibold">{s.name}</p>
            <p className="truncate text-xs text-paper/60">{s.email}</p>
          </div>
          <button className="grid h-10 w-10 place-items-center rounded-lg text-paper/70 hover:bg-paper/10 hover:text-paper" onClick={signOut} aria-label="Sair da conta" title="Sair">
            <LogOut size={17} aria-hidden />
          </button>
        </div>
      </div>
    </nav>
  );
}

/* ———————————————————————— Hoje ———————————————————————— */

function Today({ mine, open }: { mine: Enrollment[]; open: (id: string) => void }) {
  const db = useDB();
  const now = useNow();
  const s = db.session!;
  const isAdmin = s.role === "admin";
  const ids = new Set(mine.map((e) => e.id));
  const appts = db.appointments.filter((a) => ids.has(a.enrollmentId) && (isAdmin || a.therapistId === s.therapistId));
  const enr = (id: string) => db.enrollments.find((e) => e.id === id)!;
  const theme = (a: Appointment) => db.programs.find((p) => p.id === enr(a.enrollmentId)?.programId)?.sessions.find((x) => x.no === a.sessionNo)?.theme ?? "";
  const todayKey = dateKey(now);
  const today = appts.filter((a) => a.start.startsWith(todayKey) && !["remarcado", "cancelado"].includes(a.status)).sort((a, b) => a.start.localeCompare(b.start));
  const toMark = appts.filter((a) => a.status === "confirmado" && parseLocal(a.start) < now && !a.start.startsWith(todayKey)).sort((a, b) => b.start.localeCompare(a.start));
  const alerts = db.alerts.filter((a) => !a.handled && ids.has(a.enrollmentId));
  const days = Array.from({ length: 7 }, (_, i) => addDays(startOfDay(now), i));
  const weekCount = appts.filter((a) => ["confirmado", "aguardando_aprovacao"].includes(a.status) && parseLocal(a.start) >= startOfDay(now) && parseLocal(a.start) < addDays(days[6], 1)).length;
  const weekAgo = addDays(now, -7).toISOString();
  const newChecks = db.checkins.filter((c) => ids.has(c.enrollmentId) && c.createdAt >= weekAgo).length;
  const hour = now.getHours();
  const hello = hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
  const nextToday = today.find((a) => parseLocal(a.start).getTime() + 50 * 60_000 > now.getTime() && a.status !== "realizado" && a.status !== "falta");

  return (
    <div className="space-y-7">
      <section className="relative overflow-hidden rounded-[28px] bg-emerald p-6 text-paper md:p-8" style={{ background: "radial-gradient(90% 120% at 100% 120%, rgba(212,175,55,.45) 0%, #114638 40%, #0a2e25 75%)" }}>
        <p className="text-paper/75">{hello}, {firstName(s.name)}.</p>
        <h2 className="mt-1 text-[2.3rem] leading-tight md:text-5xl">
          {today.length === 0 ? "Nenhum encontro hoje." : `${today.length} encontro${today.length === 1 ? "" : "s"} hoje.`}
        </h2>
        <p className="mt-2 text-paper/80">
          {nextToday ? `O próximo é com ${firstName(enr(nextToday.enrollmentId).clientName)}, às ${hhmm(nextToday.start)}.` : now.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" })}
        </p>
        <dl className="mt-6 grid max-w-xl grid-cols-3 gap-4">
          <div><dt className="text-xs text-paper/65">Nesta semana</dt><dd className="tabular font-display text-4xl leading-tight text-gold">{weekCount}</dd></div>
          <div><dt className="text-xs text-paper/65">Pacientes ativos</dt><dd className="tabular font-display text-4xl leading-tight">{mine.length}</dd></div>
          <div><dt className="text-xs text-paper/65">Check-ins em 7 dias</dt><dd className="tabular font-display text-4xl leading-tight">{newChecks}</dd></div>
        </dl>
      </section>

      {alerts.length > 0 && (
        <ul className="space-y-2" aria-label="Alertas de risco">
          {alerts.map((a) => {
            const en = enr(a.enrollmentId);
            const chk = db.checkins.find((c) => c.id === a.checkinId);
            return (
              <li key={a.id} className="flex flex-wrap items-start justify-between gap-3 rounded-[20px] border border-danger/50 bg-[#fbeeee] p-4">
                <div className="flex gap-3">
                  <Siren size={22} className="mt-0.5 shrink-0 text-danger" aria-hidden />
                  <div>
                    <p className="font-semibold text-danger">Sinal de risco {a.messageId ? "em mensagem" : "no check-in"} de {en.clientName}</p>
                    <p className="mt-1 text-sm">“{a.messageId ? db.messages.find((m) => m.id === a.messageId)?.body : chk?.text || chk?.taskAnswer}”</p>
                    <p className="mt-1 text-xs text-ink-soft">A pessoa viu a tela de apoio com o CVV 188. Entre em contato.</p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button className="btn btn-ghost btn-sm text-danger" onClick={() => open(en.id)}>Abrir ficha</button>
                  <button className="btn btn-sm bg-danger text-paper" onClick={() => actions.handleAlert(a.id)}>Marcar como atendido</button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="grid gap-7 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <Block title="Hoje" icon={<Sun size={18} aria-hidden />}>
          {today.length === 0 ? (
            <Empty>Dia livre na agenda. Os próximos encontros aparecem na semana.</Empty>
          ) : (
            <ol className="space-y-3">
              {today.map((a) => <TodayItem key={a.id} a={a} now={now} theme={theme(a)} en={enr(a.enrollmentId)} open={open} />)}
            </ol>
          )}
        </Block>

        <Block title="Próximos 7 dias" icon={<CalendarDays size={18} aria-hidden />}>
          <ol className="space-y-2">
            {days.map((d) => {
              const k = dateKey(d);
              const list = appts.filter((a) => a.start.startsWith(k) && ["confirmado", "aguardando_aprovacao"].includes(a.status)).sort((a, b) => a.start.localeCompare(b.start));
              const isToday = k === todayKey;
              return (
                <li key={k} className={`flex gap-3 rounded-2xl p-2.5 ${isToday ? "bg-gold-pale/50" : ""}`}>
                  <div className={`grid w-12 shrink-0 place-items-center rounded-xl py-1 text-center leading-tight ${isToday ? "bg-emerald text-paper" : "bg-paper-deep text-emerald"}`}>
                    <span className="text-[0.65rem] capitalize">{d.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "")}</span>
                    <span className="tabular font-display text-2xl">{d.getDate()}</span>
                  </div>
                  <div className="flex min-w-0 flex-1 flex-wrap content-center gap-1.5">
                    {list.length === 0 && <span className="text-sm text-ink-soft/70">Livre</span>}
                    {list.map((a) => (
                      <button key={a.id} onClick={() => open(a.enrollmentId)} title={`${enr(a.enrollmentId).clientName} · encontro ${a.sessionNo}`}
                        className={`min-h-9 rounded-full px-3 text-xs font-semibold ${a.status === "aguardando_aprovacao" ? "border border-dashed border-gold-deep text-gold-deep" : "bg-emerald-soft text-emerald hover:bg-emerald hover:text-paper"}`}>
                        <span className="tabular">{hhmm(a.start)}</span> {firstName(enr(a.enrollmentId).clientName)}
                      </button>
                    ))}
                  </div>
                </li>
              );
            })}
          </ol>
          <p className="mt-3 text-xs text-ink-soft">Tracejado: aguardando aprovação da equipe.</p>
        </Block>
      </div>

      {toMark.length > 0 && (
        <Block title="Para registrar" icon={<Check size={18} aria-hidden />} note="Encontros que já passaram e ainda estão sem presença ou falta.">
          <ul className="divide-y divide-line">
            {toMark.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <button className="min-w-0 text-left" onClick={() => open(a.enrollmentId)}>
                  <span className="block font-medium">{enr(a.enrollmentId).clientName} · encontro {a.sessionNo}</span>
                  <span className="tabular block text-sm text-ink-soft">{fmtShort(a.start)}</span>
                </button>
                <MarkButtons a={a} />
              </li>
            ))}
          </ul>
        </Block>
      )}
    </div>
  );
}

function TodayItem({ a, now, theme, en, open }: { a: Appointment; now: Date; theme: string; en: Enrollment; open: (id: string) => void }) {
  const h = hoursUntil(a.start, now);
  const live = a.status === "confirmado" && h <= 0.25 && h > -1.1;
  const past = h <= 0;
  const done = a.status === "realizado" || a.status === "falta";
  return (
    <li className={`flex gap-4 rounded-[20px] border p-4 ${live ? "border-gold bg-gold-pale/50 shadow-[0_14px_30px_-20px_rgba(125,99,20,.8)]" : done ? "border-transparent bg-paper-deep/50" : "border-line bg-white/55"}`}>
      <div className="w-16 shrink-0 text-center">
        <p className={`tabular font-display text-3xl leading-none ${done ? "text-ink-soft" : "text-emerald"}`}>{hhmm(a.start)}</p>
        {live && <p className="mt-1 text-[0.7rem] font-semibold text-gold-deep">{h > 0 ? `em ${Math.max(1, Math.round(h * 60))} min` : "agora"}</p>}
      </div>
      <div className="min-w-0 flex-1">
        <button className="text-left" onClick={() => open(en.id)}>
          <span className="block font-semibold hover:underline">{en.clientName}{en.partner && <span className="font-normal text-ink-soft"> + {firstName(en.partner.name)}</span>}</span>
          <span className="block text-sm text-ink-soft">Encontro {a.sessionNo} · {theme}</span>
        </button>
        <div className="mt-3 flex flex-wrap gap-2">
          {a.status === "aguardando_aprovacao" && <span className="rounded-full bg-gold-pale px-3 py-1 text-xs font-semibold text-gold-deep">Aguardando aprovação</span>}
          {a.status === "realizado" && <span className="rounded-full bg-emerald-soft px-3 py-1 text-xs font-semibold text-emerald">Realizado</span>}
          {a.status === "falta" && <span className="rounded-full bg-[#f6e3e3] px-3 py-1 text-xs font-semibold text-danger">Falta</span>}
          {a.status === "confirmado" && a.meetUrl && !past && (
            <a href={a.meetUrl} target="_blank" rel="noreferrer" className={`btn btn-sm ${live ? "btn-primary" : "btn-ghost text-emerald"}`}><Video size={15} aria-hidden /> Abrir o Meet</a>
          )}
          {a.status === "confirmado" && past && <MarkButtons a={a} />}
          <button className="btn btn-ghost btn-sm text-emerald" onClick={() => open(en.id)}>Ficha</button>
        </div>
      </div>
    </li>
  );
}

function MarkButtons({ a }: { a: Appointment }) {
  const db = useDB();
  const [busy, setBusy] = useState(false);
  const mark = async (st: "realizado" | "falta") => {
    setBusy(true);
    const r = await actions.setAppointmentStatus(a.id, st, db.session!.name);
    setBusy(false);
    if (!r.ok) window.alert(r.error ?? "Não foi possível registrar.");
  };
  const future = parseLocal(a.start) > new Date();
  return (
    <span className="flex gap-2">
      <button className="btn btn-primary btn-sm" disabled={busy || future} title={future ? "Disponível a partir do horário do encontro" : undefined} onClick={() => mark("realizado")}>Realizado</button>
      <button className="btn btn-ghost btn-sm text-danger" disabled={busy || future} onClick={() => mark("falta")}>Falta</button>
    </span>
  );
}

function Block({ title, icon, note, children }: { title: string; icon: ReactNode; note?: string; children: ReactNode }) {
  return (
    <section className="rounded-[24px] border border-line bg-white/55 p-5 md:p-6">
      <h2 className="flex items-center gap-2 font-display text-[1.6rem] leading-tight text-emerald"><span className="text-gold-deep">{icon}</span>{title}</h2>
      {note && <p className="mt-1 text-sm text-ink-soft">{note}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl border border-dashed border-line px-5 py-8 text-center text-sm text-ink-soft">{children}</p>;
}

/* ———————————————————————— Ficha do paciente ———————————————————————— */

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

const TABS = [
  { id: "resumo", label: "Resumo", icon: Sparkles },
  { id: "checkins", label: "Check-ins", icon: Sun },
  { id: "mensagens", label: "Mensagens", icon: MessageCircle },
  { id: "notas", label: "Notas e prontuário", icon: NotebookPen },
  { id: "dados", label: "Dados", icon: UserRound },
] as const;
type Tab = (typeof TABS)[number]["id"];

function Patient({ en }: { en: Enrollment }) {
  const db = useDB();
  const now = useNow();
  const [tab, setTab] = useState<Tab>("resumo");
  const program = db.programs.find((p) => p.id === en.programId)!;
  const appts = apptsOf(db, en.id);
  const activeOf = (no: number) => appts.filter((a) => a.sessionNo === no && !["cancelado", "remarcado"].includes(a.status)).sort((a, b) => b.start.localeCompare(a.start))[0];
  const done = appts.filter((a) => a.status === "realizado").length;
  const next = appts.filter((a) => ["confirmado", "aguardando_aprovacao"].includes(a.status) && parseLocal(a.start) > now).sort((a, b) => a.start.localeCompare(b.start))[0];
  const checkins = db.checkins.filter((c) => c.enrollmentId === en.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const alert = db.alerts.some((a) => a.enrollmentId === en.id && !a.handled);
  const unread = db.messages.filter((m) => m.enrollmentId === en.id).slice(-1)[0]?.authorRole === "cliente";
  const avulso = program.slug.startsWith("atendimento-");
  const nextNo = Math.min(program.sessions.length, done + 1);
  const phone = en.phone.replace(/\D/g, "");

  return (
    <div className="space-y-6">
      <section className="rounded-[28px] border border-line bg-white/60 p-5 md:p-7">
        <div className="flex flex-wrap items-start gap-4">
          <Initials name={en.clientName} size="h-14 w-14 text-lg" tone="bg-emerald text-paper" />
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-[2.2rem] leading-tight text-emerald">{en.clientName}</h1>
            <p className="text-sm text-ink-soft">{program.name}{en.partner && ` · com ${en.partner.name}`}</p>
            {alert && <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[#fbeeee] px-3 py-1 text-xs font-semibold text-danger"><Siren size={13} aria-hidden /> Alerta de risco sem atendimento</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {phone && <a className="btn btn-ghost btn-sm text-emerald" href={`https://wa.me/55${phone}`} target="_blank" rel="noopener"><MessageCircle size={15} aria-hidden /> WhatsApp</a>}
            {next?.meetUrl && next.status === "confirmado" && <a className="btn btn-primary btn-sm" href={next.meetUrl} target="_blank" rel="noreferrer"><Video size={15} aria-hidden /> Meet do próximo</a>}
          </div>
        </div>

        {/* A jornada em 8 passos: realizado em dourado, agendado com anel, falta em vermelho. */}
        {!avulso && <ol className="mt-6 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${program.sessions.length}, minmax(0, 1fr))` }} aria-label={`${done} de ${program.sessions.length} encontros realizados`}>
          {program.sessions.map((s) => {
            const st = activeOf(s.no)?.status;
            const cls = st === "realizado" ? "bg-gold" : st === "falta" ? "bg-danger/70" : st === "confirmado" || st === "aguardando_aprovacao" ? "bg-emerald" : "bg-paper-deep";
            return (
              <li key={s.no} title={`${s.no}. ${s.theme}${st ? ` · ${st.replace("_", " ")}` : ""}`}>
                <span className={`block h-2 rounded-full ${cls}`} />
                <span className={`mt-1 block text-center text-[0.68rem] tabular ${s.no === nextNo ? "font-bold text-emerald" : "text-ink-soft"}`}>{s.no}</span>
              </li>
            );
          })}
        </ol>}
        <p className="mt-3 text-sm text-ink-soft">
          <span className="font-semibold text-ink">{avulso ? `${done}` : `${done} de ${program.sessions.length}`}</span> realizad{avulso && done === 1 ? "a" : avulso ? "as" : "os"}
          {next ? <> · próximo: <span className="tabular font-semibold text-ink">{fmtShort(next.start)}</span> (encontro {next.sessionNo})</> : " · sem próximo encontro marcado"}
        </p>
      </section>

      <div role="tablist" aria-label="Ficha" className="strip -mx-1 flex gap-1 overflow-x-auto px-1">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls={`pn-${id}`} onClick={() => setTab(id)}
            className={`flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm transition-colors ${tab === id ? "border-emerald bg-emerald text-paper" : "border-line bg-paper text-ink hover:border-emerald-lift"}`}>
            <Icon size={15} aria-hidden /> {label}
            {id === "checkins" && checkins.length > 0 && <span className={`tabular text-xs ${tab === id ? "text-paper/70" : "text-ink-soft"}`}>{checkins.length}</span>}
            {id === "mensagens" && unread && <span className="h-2 w-2 rounded-full bg-gold" aria-label="Nova mensagem" />}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`pn-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === "resumo" && <Summary en={en} nextNo={nextNo} />}
        {tab === "checkins" && <CheckinsTab en={en} />}
        {tab === "mensagens" && (
          <div className="grid gap-6 lg:grid-cols-2">
            <Questions enrollmentId={en.id} memberEmail={en.clientEmail} as="terapeuta" />
            {en.partner && en.partner.status === "ativo" && <Questions enrollmentId={en.id} memberEmail={en.partner.email} as="terapeuta" />}
          </div>
        )}
        {tab === "notas" && <Notes en={en} nextNo={nextNo} />}
        {tab === "dados" && <Data en={en} />}
      </div>
    </div>
  );
}

function Summary({ en, nextNo }: { en: Enrollment; nextNo: number }) {
  const db = useDB();
  const [showAi, setShowAi] = useState(false);
  const program = db.programs.find((p) => p.id === en.programId)!;
  const sess = program.sessions[nextNo - 1];
  const checkins = db.checkins.filter((c) => c.enrollmentId === en.id);
  const lastNote = db.notes.filter((n) => n.enrollmentId === en.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="relative overflow-hidden rounded-[24px] bg-emerald p-6 text-paper">
        <Sparkles aria-hidden size={110} strokeWidth={0.8} className="absolute -right-5 -top-5 text-gold/15" />
        <p className="text-sm text-gold">{program.slug.startsWith("atendimento-") ? `Próxima consulta: ${nextNo}` : `Próximo encontro: ${nextNo} de ${program.sessions.length}`}</p>
        <h2 className="mt-2 text-3xl">{sess?.theme}</h2>
        {sess?.task && <p className="mt-3 text-sm leading-relaxed text-paper/85"><span className="text-paper/60">Tarefa combinada: </span>{sess.task}</p>}
      </section>

      <section className="rounded-[24px] border border-gold/60 bg-gold-pale/40 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-2xl text-emerald"><Sparkles size={18} aria-hidden /> Resumo pré-sessão</h2>
          <button className="btn btn-ghost btn-sm text-emerald" onClick={() => setShowAi(!showAi)}>{showAi ? "Ocultar" : "Gerar resumo"}</button>
        </div>
        {showAi ? (
          <>
            <p className="mt-3 whitespace-pre-line text-sm">{mockSummary(en, db)}</p>
            <p className="mt-3 text-xs text-gold-deep">Prévia sem IA. O resumo é só para você e nunca vai ao cliente sem a sua revisão.</p>
          </>
        ) : <p className="mt-2 text-sm text-ink-soft">Junta os últimos check-ins e a última nota para você chegar ao encontro com o contexto fresco.</p>}
      </section>

      <section className="rounded-[24px] border border-line bg-white/55 p-6">
        <h2 className="text-2xl text-emerald">Clima das semanas</h2>
        {checkins.length === 0 ? <p className="mt-2 text-sm text-ink-soft">Nenhum check-in ainda.</p> : <MoodBars list={checkins} />}
      </section>

      <section className="rounded-[24px] border border-line bg-white/55 p-6">
        <h2 className="text-2xl text-emerald">Última nota</h2>
        {lastNote ? (
          <>
            <p className="mt-1 text-xs text-ink-soft">Encontro {lastNote.sessionNo} · {new Date(lastNote.createdAt).toLocaleDateString("pt-BR")}</p>
            <p className="mt-2 text-sm leading-relaxed">{lastNote.text}</p>
          </>
        ) : <p className="mt-2 text-sm text-ink-soft">Nenhuma nota ainda. Escreva na aba Notas e prontuário.</p>}
      </section>
    </div>
  );
}

function MoodBars({ list }: { list: DB["checkins"] }) {
  const last = [...list].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(-10);
  return (
    <div className="mt-4 flex h-40 items-end gap-2">
      {last.map((c) => {
        const m = MOODS[c.mood - 1];
        return (
          <div key={c.id} className="flex flex-1 flex-col items-center gap-1.5" title={`${new Date(c.createdAt).toLocaleDateString("pt-BR")} · ${m.label}`}>
            <m.icon size={17} strokeWidth={1.8} style={{ color: m.color }} aria-hidden />
            <span className={`w-full max-w-8 rounded-t-md ${c.risk ? "ring-2 ring-danger" : ""}`} style={{ height: `${c.mood * 18}px`, background: m.color }} />
            <span className="tabular text-[0.7rem] text-ink-soft">E{c.sessionNo}</span>
            <span className="sr-only">{m.label}</span>
          </div>
        );
      })}
    </div>
  );
}

function CheckinsTab({ en }: { en: Enrollment }) {
  const db = useDB();
  const list = db.checkins.filter((c) => c.enrollmentId === en.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (!list.length) return <Empty>Nenhum check-in ainda. Eles chegam aqui toda semana, antes de cada encontro.</Empty>;
  return (
    <ul className="space-y-3">
      {list.map((c) => {
        const m = MOODS[c.mood - 1];
        return (
          <li key={c.id} className={`flex gap-4 rounded-[20px] p-5 ${c.risk ? "border border-danger/50 bg-[#fbeeee]" : "border border-line bg-white/55"}`}>
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl" style={{ background: `${m.color}22` }}>
              <m.icon size={24} strokeWidth={1.6} style={{ color: m.color }} aria-hidden />
            </span>
            <div className="min-w-0 flex-1 text-sm">
              <p className="text-xs text-ink-soft">
                <span className="font-semibold" style={{ color: m.color }}>{m.label}</span> · antes do encontro {c.sessionNo} · {new Date(c.createdAt).toLocaleDateString("pt-BR")}
                {c.authorEmail !== en.clientEmail && ` · ${en.partner?.name ?? c.authorEmail}`}
              </p>
              <p className="mt-1.5 leading-relaxed">{c.text || <span className="text-ink-soft">Sem comentário.</span>}</p>
              {c.taskAnswer && <p className="mt-2 rounded-xl bg-paper-deep/60 px-3 py-2 text-ink-soft"><span className="font-semibold text-ink">Tarefa: </span>{c.taskAnswer}</p>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Notes({ en, nextNo }: { en: Enrollment; nextNo: number }) {
  const db = useDB();
  const [text, setText] = useState("");
  const appts = apptsOf(db, en.id);
  const notes = db.notes.filter((n) => n.enrollmentId === en.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section className="rounded-[24px] border border-line bg-white/55 p-6">
        <h2 className="text-2xl text-emerald">Notas clínicas</h2>
        <p className="mt-1 text-sm text-ink-soft">Privadas: só a equipe clínica lê.</p>
        <form className="mt-4" onSubmit={(e) => { e.preventDefault(); if (!text.trim()) return; actions.addNote(en.id, nextNo, text.trim()); setText(""); }}>
          <label htmlFor="nota" className="label">Nota do encontro {nextNo}</label>
          <textarea id="nota" rows={4} className="field" value={text} onChange={(e) => setText(e.target.value)} />
          <button className="btn btn-primary btn-sm mt-2" disabled={!text.trim()}>Salvar nota</button>
        </form>
        <ol className="mt-5 space-y-3 border-l border-line pl-4">
          {notes.map((n) => (
            <li key={n.id} className="text-sm">
              <p className="text-xs text-ink-soft">Encontro {n.sessionNo} · {new Date(n.createdAt).toLocaleDateString("pt-BR")}</p>
              <p className="mt-1 leading-relaxed">{n.text}</p>
            </li>
          ))}
          {notes.length === 0 && <li className="text-sm text-ink-soft">Nenhuma nota ainda.</li>}
        </ol>
      </section>
      <div className="space-y-6">
        {db.session?.real ? (
          <SessionRecords
            enrollmentId={en.id}
            appointments={appts
              .filter((a) => ["confirmado", "realizado", "falta"].includes(a.status) && parseLocal(a.start) <= new Date())
              .map((a) => ({ id: a.id, sessionNo: a.sessionNo, start: a.start }))}
          />
        ) : (
          <Empty>O prontuário com gravação e transcrição funciona na conta real. Na demonstração, use as notas ao lado.</Empty>
        )}
      </div>
    </div>
  );
}

function Data({ en }: { en: Enrollment }) {
  const db = useDB();
  const program = db.programs.find((p) => p.id === en.programId);
  const th = db.therapists.find((t) => t.id === en.therapistId);
  return (
    <div className="space-y-6">
      <dl className="grid gap-x-6 gap-y-4 rounded-[24px] border border-line bg-white/55 p-6 text-sm sm:grid-cols-2 lg:grid-cols-3">
        <div><dt className="text-xs text-ink-soft">E-mail</dt><dd className="font-medium">{en.clientEmail}</dd></div>
        <div><dt className="text-xs text-ink-soft">Telefone</dt><dd className="tabular font-medium">{en.phone || "—"}</dd></div>
        <div><dt className="text-xs text-ink-soft">Programa</dt><dd className="font-medium">{program?.name}</dd></div>
        <div><dt className="text-xs text-ink-soft">Psicanalista</dt><dd className="font-medium">{th?.name}</dd></div>
        <div><dt className="text-xs text-ink-soft">Matrícula em</dt><dd className="tabular font-medium">{new Date(en.createdAt).toLocaleDateString("pt-BR")}</dd></div>
        {en.partner && <div><dt className="text-xs text-ink-soft">Parceiro(a)</dt><dd className="font-medium">{en.partner.name} ({en.partner.status})</dd></div>}
      </dl>
      <ValorCombinado en={en} />
      {db.session?.real ? <Anamnese enrollmentId={en.id} mode="equipe" /> : <Empty>A ficha de anamnese aparece aqui na conta real.</Empty>}
    </div>
  );
}
