"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpenText, CalendarDays, ChevronRight, CircleCheckBig, Download, ExternalLink, LayoutDashboard, LogOut, Menu,
  MessageCircle, MessagesSquare, Link2, Plus, RotateCcw, ScrollText, Search, Settings2, Stethoscope, AlertTriangle, UsersRound, Video, Wallet, X,
} from "lucide-react";
import { downloadPost } from "./Anamnese";
import { Gate } from "./Gate";
import { Mark } from "./Logo";
import { NotificationBell } from "./NotificationBell";
import { iconKeys } from "./ProgramIcon";
import { actions, apptsOf, creditsOf, useDB, useReady } from "@/lib/store";
import { brl, uid } from "@/lib/format";
import { addDays, dateKey, fmtShort, parseLocal, startOfDay } from "@/lib/agenda";
import type { Appointment, Approval, DB, Enrollment, Payment, Program, Settings, Therapist, Track } from "@/lib/types";
import { readMeet, writeMeet } from "@/lib/catalog";
import { PanelSkeleton } from "./Skeleton";
import { ValorCombinado } from "./ValorCombinado";
import { LinkMatricula } from "./LinkMatricula";

/* ———————————————————————— Estrutura: menu lateral + barra do topo ———————————————————————— */

const SECTIONS = [
  { id: "visao", label: "Visão geral", icon: LayoutDashboard },
  { id: "agenda", label: "Agenda", icon: CalendarDays },
  { id: "aprovacoes", label: "Aprovações", icon: CircleCheckBig },
  { id: "matriculas", label: "Matrículas", icon: UsersRound },
  { id: "pagamentos", label: "Pagamentos", icon: Wallet },
  { id: "programas", label: "Programas", icon: BookOpenText },
  { id: "atendimento", label: "Desk Aurora", icon: MessagesSquare },
  { id: "equipe", label: "Equipe e horários", icon: Stethoscope },
  { id: "configuracoes", label: "Configurações", icon: Settings2 },
  { id: "registros", label: "Registros", icon: ScrollText },
] as const;
/** Desk Aurora: a central de atendimento (WhatsApp comercial, e-mail, IA), parte do sistema. */
const DESK_URL = process.env.NEXT_PUBLIC_DESK_URL || "https://desk.centralaurora.com.br";

type SectionId = (typeof SECTIONS)[number]["id"];
const isSection = (s: string): s is SectionId => SECTIONS.some((x) => x.id === s);

const hrefOf = (s: SectionId) => (s === "visao" ? "/admin" : `/admin/${s}`);

/** Seção atual no endereço (/admin/matriculas etc.): o botão voltar funciona e dá para mandar o link de uma seção.
 *  A troca usa history.pushState, que o Next acompanha no usePathname sem recarregar a página. */
function useSection(): [SectionId, (s: SectionId) => void] {
  const path = usePathname() ?? "/admin";
  const seg = path.split("/")[2] ?? "";
  const sec: SectionId = isSection(seg) ? seg : "visao";
  useEffect(() => {
    // Links antigos com # (ex.: /admin#matriculas) viram o endereço novo.
    const h = location.hash.slice(1);
    if (isSection(h)) history.replaceState(null, "", hrefOf(h));
  }, []);
  const go = (s: SectionId) => {
    if (location.pathname !== hrefOf(s)) history.pushState(null, "", hrefOf(s));
    document.getElementById("painel-conteudo")?.focus({ preventScroll: true });
    scrollTo({ top: 0 });
  };
  return [sec, go];
}

export function Admin() {
  const db = useDB();
  const ready = useReady();
  const [sec, go] = useSection();
  const [menu, setMenu] = useState(false);
  const [openEnr, setOpenEnr] = useState<string | null>(null);

  if (!ready) return <PanelSkeleton />;
  if (db.session?.role !== "admin")
    return <Gate title="Área da administração" text="Entre com a conta de administração para continuar." cta="Entrar" href="/entrar" />;

  const badges: Partial<Record<SectionId, number>> = {
    aprovacoes: db.approvals.filter((a) => a.status === "pendente").length,
    matriculas: db.alerts.filter((a) => !a.handled).length,
  };
  const current = SECTIONS.find((s) => s.id === sec)!;
  const navigate = (s: SectionId) => { setMenu(false); go(s); };
  const openEnrollment = (id: string) => { setOpenEnr(id); navigate("matriculas"); };

  return (
    <div className="min-h-dvh bg-paper lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
      <aside className="hidden lg:block">
        <div className="sticky top-0 h-dvh"><Sidebar sec={sec} go={navigate} badges={badges} /></div>
      </aside>

      {menu && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu do painel">
          <button className="absolute inset-0 bg-emerald-deep/60" aria-label="Fechar menu" onClick={() => setMenu(false)} />
          <div className="absolute inset-y-0 left-0 w-72 max-w-[85vw] shadow-2xl"><Sidebar sec={sec} go={navigate} badges={badges} onClose={() => setMenu(false)} /></div>
        </div>
      )}

      <div className="min-w-0">
        <header className="sticky top-0 z-30 border-b border-line bg-paper/95 backdrop-blur">
          <div className="flex h-16 items-center gap-3 px-4 md:px-8">
            <button className="grid h-11 w-11 place-items-center rounded-xl text-emerald hover:bg-paper-deep lg:hidden" aria-label="Abrir menu" onClick={() => setMenu(true)}>
              <Menu size={22} aria-hidden />
            </button>
            <h1 className="min-w-0 flex-1 truncate whitespace-nowrap font-display text-[1.4rem] leading-tight text-emerald sm:flex-none md:text-[1.9rem]">{current.label}</h1>
            <div className="ml-auto flex items-center gap-2">
              <NotificationBell />
              <ClientSearch onPick={openEnrollment} />
            </div>
          </div>
        </header>

        <div id="painel-conteudo" tabIndex={-1} className="mx-auto max-w-[76rem] px-4 py-6 outline-none md:px-8 md:py-8">
          {sec === "visao" && <Overview go={navigate} openEnrollment={openEnrollment} />}
          {sec === "agenda" && <AgendaView openEnrollment={openEnrollment} />}
          {sec === "aprovacoes" && <Approvals />}
          {sec === "matriculas" && <Enrollments openId={openEnr} setOpenId={setOpenEnr} />}
          {sec === "pagamentos" && <Payments openEnrollment={openEnrollment} />}
          {sec === "programas" && <Programs />}
          {sec === "atendimento" && <Atendimento />}
          {sec === "equipe" && <Team />}
          {sec === "configuracoes" && <SettingsForm />}
          {sec === "registros" && <Logs />}
        </div>
      </div>
    </div>
  );
}

function Sidebar({ sec, go, badges, onClose }: { sec: SectionId; go: (s: SectionId) => void; badges: Partial<Record<SectionId, number>>; onClose?: () => void }) {
  const router = useRouter();
  const db = useDB();
  async function signOut() {
    if (db.session?.real) await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    actions.logout();
    router.push("/entrar");
  }
  return (
    <nav aria-label="Seções do painel" className="flex h-full flex-col bg-emerald-deep text-paper">
      <div className="flex h-16 items-center gap-3 px-5">
        <Mark className="h-8 w-8" tone="gold" />
        <div className="leading-tight">
          <p className="font-display text-xl">Instituto Aurora</p>
          <p className="text-xs text-paper/60">Gestão</p>
        </div>
        {onClose && (
          <button className="ml-auto grid h-11 w-11 place-items-center rounded-xl hover:bg-paper/10" aria-label="Fechar menu" onClick={onClose}>
            <X size={20} aria-hidden />
          </button>
        )}
      </div>
      <ul className="mt-4 flex-1 space-y-0.5 overflow-y-auto px-3">
        {SECTIONS.map(({ id, label, icon: Icon }) => {
          const on = sec === id;
          const n = badges[id] ?? 0;
          return (
            <li key={id}>
              <a
                href={hrefOf(id)}
                onClick={(e) => { e.preventDefault(); go(id); }}
                aria-current={on ? "page" : undefined}
                className={`group flex min-h-11 items-center gap-3 rounded-xl px-3 text-[0.92rem] transition-colors ${on ? "bg-paper text-emerald font-semibold" : "text-paper/80 hover:bg-paper/10 hover:text-paper"}`}
              >
                <Icon size={18} aria-hidden className={on ? "text-emerald" : "text-gold/90"} />
                <span className="flex-1">{label}</span>
                {n > 0 && (
                  <span className={`tabular min-w-6 rounded-full px-1.5 text-center text-xs font-bold leading-6 ${on ? "bg-gold text-emerald" : "bg-gold text-emerald-deep"}`}>
                    {n}<span className="sr-only"> {id === "matriculas" ? "alertas" : "pendentes"}</span>
                  </span>
                )}
              </a>
            </li>
          );
        })}
      </ul>
      <div className="border-t border-paper/10 p-3 text-sm">
        <a href={DESK_URL} target="_blank" rel="noopener" className="mb-1 flex min-h-11 items-center gap-3 rounded-xl bg-gold px-3 font-semibold text-emerald-deep hover:brightness-105">
          <MessagesSquare size={17} aria-hidden /> <span className="flex-1">Abrir o Desk Aurora</span> <ExternalLink size={14} aria-hidden />
        </a>
        <Link href="/terapeuta" className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-paper/80 hover:bg-paper/10 hover:text-paper">
          <MessageCircle size={17} aria-hidden className="text-gold/90" /> Atendimentos e prontuários
        </Link>
        <a href="/" target="_blank" rel="noopener" className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-paper/80 hover:bg-paper/10 hover:text-paper">
          <ExternalLink size={17} aria-hidden className="text-gold/90" /> Ver o site
        </a>
        <div className="mt-2 flex items-center gap-3 rounded-xl bg-paper/5 px-3 py-2.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gold font-semibold text-emerald-deep" aria-hidden>
            {(db.session?.name ?? "A").trim().charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate font-semibold">{db.session?.name}</p>
            <p className="truncate text-xs text-paper/60">{db.session?.email}</p>
          </div>
          <button className="grid h-10 w-10 place-items-center rounded-lg text-paper/70 hover:bg-paper/10 hover:text-paper" onClick={signOut} aria-label="Sair da conta" title="Sair">
            <LogOut size={17} aria-hidden />
          </button>
        </div>
      </div>
    </nav>
  );
}

/** Busca de cliente na barra do topo: digite o nome ou e-mail e abra a ficha. */
function ClientSearch({ onPick }: { onPick: (id: string) => void }) {
  const db = useDB();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const term = norm(q.trim());
  const hits = term.length < 2 ? [] : db.enrollments.filter((e) => norm(`${e.clientName} ${e.clientEmail} ${e.partner?.name ?? ""}`).includes(term)).slice(0, 7);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    addEventListener("mousedown", h);
    return () => removeEventListener("mousedown", h);
  }, []);
  // No celular a busca é uma lupa; tocada, ocupa o cabeçalho inteiro.
  const [wide, setWide] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const close = () => { setWide(false); setOpen(false); setQ(""); };
  const pick = (id: string) => { onPick(id); setQ(""); setOpen(false); setWide(false); };
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        className={`grid h-11 w-11 place-items-center rounded-full border border-line text-emerald sm:hidden ${wide ? "invisible" : ""}`}
        aria-label="Buscar cliente"
        onClick={() => { setWide(true); requestAnimationFrame(() => input.current?.focus()); }}
      >
        <Search size={19} aria-hidden />
      </button>
      <div className={wide ? "fixed inset-x-0 top-0 z-40 flex h-16 items-center gap-2 border-b border-line bg-paper px-3" : "hidden sm:block"}>
        <div className="relative flex-1">
          <label htmlFor="busca-cliente" className="sr-only">Buscar cliente</label>
          <Search size={17} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
          <input
            ref={input}
            id="busca-cliente" type="search" autoComplete="off" placeholder="Buscar cliente"
            role="combobox" aria-expanded={open && hits.length > 0} aria-controls="busca-cliente-lista" aria-autocomplete="list"
            className="h-11 w-full rounded-full border border-line bg-paper pl-9 pr-4 text-base outline-none transition-[width,border-color] focus:border-emerald-lift sm:w-56 sm:text-sm sm:focus:w-80"
            value={q}
            onChange={(e) => { setQ(e.target.value); setOpen(true); setHi(0); }}
            onFocus={() => setOpen(true)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(h + 1, hits.length - 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
              if (e.key === "Enter" && hits[hi]) { e.preventDefault(); pick(hits[hi].id); }
              if (e.key === "Escape") { if (wide) close(); else setOpen(false); }
            }}
          />
        </div>
        {wide && (
          <button type="button" className="min-h-11 px-2 text-sm font-semibold text-emerald" onClick={close}>
            Cancelar
          </button>
        )}
      </div>
      {open && term.length >= 2 && (
        <ul id="busca-cliente-lista" role="listbox" className={`${wide ? "fixed inset-x-3 top-[4.25rem]" : "absolute right-0 top-12 w-[22rem]"} z-40 max-h-[70dvh] overflow-y-auto rounded-2xl border border-line bg-paper py-1 shadow-[0_18px_40px_-12px_rgba(6,28,22,.35)]`}>
          {hits.length === 0 && <li className="px-4 py-3 text-sm text-ink-soft">Nenhuma matrícula com esse nome ou e-mail.</li>}
          {hits.map((e, i) => (
            <li key={e.id} role="option" aria-selected={i === hi}>
              <button className={`flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-left ${i === hi ? "bg-paper-deep" : "hover:bg-paper-deep/60"}`} onMouseEnter={() => setHi(i)} onClick={() => pick(e.id)}>
                <Initials name={e.clientName} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{e.clientName}</span>
                  <span className="block truncate text-xs text-ink-soft">{db.programs.find((p) => p.id === e.programId)?.name ?? "Programa"} · {e.clientEmail}</span>
                </span>
                <StatusChip kind="enr" status={e.status} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ———————————————————————— Peças comuns ———————————————————————— */

const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const CHIP: Record<string, Record<string, [string, string]>> = {
  enr: {
    ativa: ["Ativa", "bg-emerald-soft text-emerald"],
    aguardando_pagamento: ["Aguardando pagamento", "bg-gold-pale text-gold-deep"],
    concluida: ["Concluída", "bg-paper-deep text-ink-soft"],
    cancelada: ["Cancelada", "bg-[#f6e3e3] text-danger"],
  },
  pay: {
    aprovado: ["Aprovado", "bg-emerald-soft text-emerald"],
    pendente: ["Pendente", "bg-gold-pale text-gold-deep"],
    aguardando_confirmacao: ["Conferir Pix", "bg-gold-pale text-gold-deep"],
    expirado: ["Expirado", "bg-paper-deep text-ink-soft"],
    estornado: ["Estornado", "bg-[#f6e3e3] text-danger"],
  },
  apt: {
    confirmado: ["Confirmado", "bg-emerald-soft text-emerald"],
    aguardando_aprovacao: ["Aguardando aprovação", "bg-gold-pale text-gold-deep"],
    realizado: ["Realizado", "bg-paper-deep text-ink-soft"],
    falta: ["Falta", "bg-[#f6e3e3] text-danger"],
    remarcado: ["Remarcado", "bg-paper-deep text-ink-soft"],
    cancelado: ["Cancelado", "bg-paper-deep text-ink-soft"],
  },
};
function StatusChip({ kind, status }: { kind: "enr" | "pay" | "apt"; status: string }) {
  const [label, cls] = CHIP[kind][status] ?? [status.replace(/_/g, " "), "bg-paper-deep text-ink-soft"];
  return <span className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls}`}>{label}</span>;
}

function Initials({ name, size = "h-9 w-9 text-sm" }: { name: string; size?: string }) {
  const ini = name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
  return <span aria-hidden className={`grid shrink-0 place-items-center rounded-full bg-emerald-soft font-semibold text-emerald ${size}`}>{ini}</span>;
}

function Panel({ title, action, children, className = "" }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-[22px] border border-line bg-white/55 p-5 md:p-6 ${className}`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-[1.4rem] leading-tight text-emerald">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl border border-dashed border-line px-5 py-8 text-center text-sm text-ink-soft">{children}</p>;
}

/** Filtro em pílulas (segmentado), com contagem. */
function Segments<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { v: T; l: string; n?: number }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="strip -mx-1 flex gap-1 overflow-x-auto px-1">
      {options.map((o) => (
        <button
          key={o.v} role="radio" aria-checked={value === o.v} onClick={() => onChange(o.v)}
          className={`min-h-10 shrink-0 rounded-full border px-3.5 text-sm transition-colors ${value === o.v ? "border-emerald bg-emerald text-paper" : "border-line bg-paper text-ink hover:border-emerald-lift"}`}
        >
          {o.l}{o.n !== undefined && <span className={`tabular ml-1.5 ${value === o.v ? "text-paper/70" : "text-ink-soft"}`}>{o.n}</span>}
        </button>
      ))}
    </div>
  );
}

const monthKey = (iso: string) => iso.slice(0, 7);
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const net = (p: Payment) => p.amountCents - p.feeCents;
const hhmm = (iso: string) => iso.slice(11, 16).replace(":", "h");
const dayLabel = (d: Date, today: Date) => {
  const diff = Math.round((startOfDay(d).getTime() - startOfDay(today).getTime()) / 864e5);
  const base = d.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
  return diff === 0 ? `Hoje, ${base}` : diff === 1 ? `Amanhã, ${base}` : diff === -1 ? `Ontem, ${base}` : base.charAt(0).toUpperCase() + base.slice(1);
};

/* ———————————————————————— Visão geral ———————————————————————— */

function Overview({ go, openEnrollment }: { go: (s: SectionId) => void; openEnrollment: (id: string) => void }) {
  const db = useDB();
  const [now] = useState(() => new Date());
  const m = useMemo(() => metrics(db, now), [db, now]);
  const hour = now.getHours();
  const hello = hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-ink-soft">
          {hello}, <span className="font-semibold text-ink">{db.session?.name?.split(" ")[0]}</span>. {dayLabel(now, now).replace("Hoje, ", "Hoje é ")}.
        </p>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
        <Today now={now} openEnrollment={openEnrollment} />
        <Queue now={now} go={go} openEnrollment={openEnrollment} />
      </div>

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[22px] border border-line bg-line md:grid-cols-5">
        <Kpi label="Receita líquida no mês" value={brl(m.monthNet)} note={m.deltaNote} tone={m.delta === null ? undefined : m.delta >= 0 ? "up" : "down"} />
        <Kpi label="Matrículas ativas" value={String(m.active)} note={`${m.newThisMonth} nova${m.newThisMonth === 1 ? "" : "s"} no mês`} />
        <Kpi label="Encontros nesta semana" value={String(m.weekTotal)} note={`${m.weekDone} já realizado${m.weekDone === 1 ? "" : "s"}`} />
        <Kpi label="Faltas em 30 dias" value={`${m.noShowRate}%`} note={`${m.noShows} de ${m.past30} encontros`} tone={m.noShowRate > 15 ? "down" : undefined} />
        <Kpi label="Ticket médio" value={brl(m.avgTicket)} note={`${m.paidCount} pagamento${m.paidCount === 1 ? "" : "s"} aprovado${m.paidCount === 1 ? "" : "s"}`} />
      </dl>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Panel title="Receita líquida por mês" action={<span className="text-xs text-ink-soft">últimos 6 meses</span>}>
          <RevenueBars months={m.months} />
        </Panel>
        <Panel title="Programas" action={<button className="-my-2 min-h-11 px-2 text-sm font-semibold text-emerald hover:underline" onClick={() => go("programas")}>Gerenciar</button>}>
          <ul className="space-y-3.5">
            {m.byProgram.map((x) => (
              <li key={x.id}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="truncate font-medium">{x.name}</span>
                  <span className="tabular shrink-0 text-ink-soft">{x.active} em andamento</span>
                </div>
                <div className="mt-1.5 flex items-center gap-3">
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-paper-deep">
                    <span className="block h-full rounded-full bg-emerald-lift" style={{ width: `${(x.total / m.maxProgram) * 100}%` }} />
                  </span>
                  <span className="tabular w-24 shrink-0 text-right text-xs text-ink-soft">{brl(x.total)}</span>
                </div>
              </li>
            ))}
            {m.byProgram.length === 0 && <li className="text-sm text-ink-soft">Nenhum programa cadastrado.</li>}
          </ul>
        </Panel>
      </div>
    </div>
  );
}

function metrics(db: DB, now: Date) {
  const paid = db.payments.filter((p) => p.status === "aprovado");
  const thisM = monthKey(now.toISOString());
  const prevD = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevM = `${prevD.getFullYear()}-${String(prevD.getMonth() + 1).padStart(2, "0")}`;
  const sumMonth = (k: string) => paid.filter((p) => monthKey(p.createdAt) === k).reduce((s, p) => s + net(p), 0);
  const monthNet = sumMonth(thisM);
  const prevNet = sumMonth(prevM);
  const delta = prevNet > 0 ? Math.round(((monthNet - prevNet) / prevNet) * 100) : null;
  const deltaNote = delta === null ? (prevNet === 0 && monthNet > 0 ? "primeiro mês com receita" : "sem base no mês anterior") : `${delta >= 0 ? "+" : ""}${delta}% sobre ${MONTHS[prevD.getMonth()]}`;

  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    return { k, label: MONTHS[d.getMonth()], v: sumMonth(k), current: k === thisM };
  });

  const active = db.enrollments.filter((e) => e.status === "ativa").length;
  const newThisMonth = db.enrollments.filter((e) => monthKey(e.createdAt) === thisM).length;

  const wk0 = startOfDay(addDays(now, -((now.getDay() + 6) % 7)));
  const wk1 = addDays(wk0, 7);
  const live = ["confirmado", "aguardando_aprovacao", "realizado", "falta"];
  const week = db.appointments.filter((a) => a.enrollmentId !== "busy" && live.includes(a.status) && parseLocal(a.start) >= wk0 && parseLocal(a.start) < wk1);
  const past = db.appointments.filter((a) => (a.status === "realizado" || a.status === "falta") && parseLocal(a.start) >= addDays(now, -30) && parseLocal(a.start) <= now);
  const noShows = past.filter((a) => a.status === "falta").length;

  const byProgram = db.programs
    .map((p) => {
      const enr = new Set(db.enrollments.filter((e) => e.programId === p.id).map((e) => e.id));
      return {
        id: p.id, name: p.name,
        total: paid.filter((x) => enr.has(x.enrollmentId)).reduce((s, x) => s + net(x), 0),
        active: db.enrollments.filter((e) => e.programId === p.id && e.status === "ativa").length,
      };
    })
    .sort((a, b) => b.total - a.total || b.active - a.active);

  return {
    monthNet, delta, deltaNote, months, active, newThisMonth,
    weekTotal: week.length, weekDone: week.filter((a) => a.status === "realizado").length,
    past30: past.length, noShows, noShowRate: past.length ? Math.round((noShows / past.length) * 100) : 0,
    paidCount: paid.length, avgTicket: paid.length ? Math.round(paid.reduce((s, p) => s + p.amountCents, 0) / paid.length) : 0,
    byProgram, maxProgram: Math.max(1, ...byProgram.map((x) => x.total)),
  };
}

function Kpi({ label, value, note, tone }: { label: string; value: string; note: string; tone?: "up" | "down" }) {
  return (
    <div className="min-w-0 bg-paper px-4 py-4 sm:px-5">
      <dt className="text-xs font-medium text-ink-soft">{label}</dt>
      <dd className="tabular mt-1.5 break-words text-[1.3rem] font-semibold sm:text-[1.55rem] leading-tight tracking-tight text-emerald">{value}</dd>
      <dd className={`mt-1 text-xs ${tone === "up" ? "text-ok" : tone === "down" ? "text-danger" : "text-ink-soft"}`}>{note}</dd>
    </div>
  );
}

function RevenueBars({ months }: { months: { k: string; label: string; v: number; current: boolean }[] }) {
  const max = Math.max(1, ...months.map((m) => m.v));
  const total = months.reduce((s, m) => s + m.v, 0);
  return (
    <figure>
      <div className="flex h-44 items-end gap-3" role="img" aria-label={`Receita líquida dos últimos 6 meses: ${months.map((m) => `${m.label} ${brl(m.v)}`).join(", ")}`}>
        {months.map((m) => (
          <div key={m.k} className="flex h-full flex-1 flex-col justify-end">
            <span className="tabular mb-1 text-center text-[0.72rem] text-ink-soft">{m.v ? brl(m.v).replace(",00", "") : ""}</span>
            <span className={`block min-h-[3px] rounded-t-lg ${m.current ? "bg-gold" : "bg-emerald-lift/85"}`} style={{ height: `${(m.v / max) * 100}%` }} />
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-3 border-t border-line pt-2">
        {months.map((m) => <span key={m.k} className={`flex-1 text-center text-xs ${m.current ? "font-semibold text-emerald" : "text-ink-soft"}`}>{m.label}</span>)}
      </div>
      <figcaption className="mt-3 text-xs text-ink-soft">Total no período: <span className="tabular font-semibold text-ink">{brl(total)}</span>. O mês atual aparece em dourado.</figcaption>
    </figure>
  );
}

/** Linha do tempo de hoje: uma faixa por psicanalista, um bloco por encontro, e a hora atual marcada. */
function Today({ now, openEnrollment }: { now: Date; openEnrollment: (id: string) => void }) {
  const db = useDB();
  const today = dateKey(now);
  const appts = db.appointments.filter((a) => a.enrollmentId !== "busy" && a.start.startsWith(today) && a.status !== "remarcado" && a.status !== "cancelado");
  const ths = db.therapists;
  const h0 = Math.min(8, ...ths.map((t) => t.startHour));
  const h1 = Math.max(20, ...ths.map((t) => t.endHour + 1));
  const span = h1 - h0;
  const pos = (iso: string) => ((parseLocal(iso).getHours() + parseLocal(iso).getMinutes() / 60 - h0) / span) * 100;
  const nowPos = ((now.getHours() + now.getMinutes() / 60 - h0) / span) * 100;
  const len = 50 / 60 / span * 100;
  const next = db.appointments
    .filter((a) => a.enrollmentId !== "busy" && ["confirmado", "aguardando_aprovacao"].includes(a.status) && parseLocal(a.start) > now)
    .sort((a, b) => a.start.localeCompare(b.start))[0];
  const nameOf = (a: Appointment) => db.enrollments.find((e) => e.id === a.enrollmentId)?.clientName ?? "Cliente";
  const tone: Record<string, string> = {
    confirmado: "bg-emerald text-paper",
    aguardando_aprovacao: "bg-gold text-emerald-deep",
    realizado: "bg-emerald-soft text-emerald",
    falta: "bg-[#f6e3e3] text-danger line-through",
  };

  return (
    <Panel title="Hoje no consultório" action={<span className="tabular text-sm text-ink-soft">{appts.length} encontro{appts.length === 1 ? "" : "s"}</span>}>
      {appts.length === 0 ? (
        <div className="flex min-h-40 flex-col items-center justify-center gap-1 rounded-2xl bg-paper-deep/50 p-6 text-center">
          <p className="font-medium text-emerald">Nenhum encontro marcado para hoje.</p>
          {next && <p className="text-sm text-ink-soft">Próximo: {nameOf(next)}, {fmtShort(next.start)}.</p>}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <div className="relative min-w-[34rem]">
            <div className="ml-28 flex justify-between pb-2 text-[0.7rem] text-ink-soft">
              {Array.from({ length: Math.floor(span / 2) + 1 }, (_, i) => <span key={i} className="tabular">{String(h0 + i * 2).padStart(2, "0")}h</span>)}
            </div>
            <ul className="space-y-2">
              {ths.map((t) => {
                const mine = appts.filter((a) => a.therapistId === t.id);
                return (
                  <li key={t.id} className="flex items-center gap-3">
                    <span className="w-25 shrink-0 truncate text-sm font-medium" title={t.name}>{t.short || t.name}</span>
                    <div className="relative h-12 flex-1 rounded-xl bg-paper-deep/60">
                      <span aria-hidden className="absolute inset-y-0 rounded-xl bg-paper" style={{ left: `${((t.startHour - h0) / span) * 100}%`, width: `${((t.endHour + 1 - t.startHour) / span) * 100}%` }} />
                      {mine.map((a) => (
                        <button
                          key={a.id}
                          onClick={() => openEnrollment(a.enrollmentId)}
                          title={`${hhmm(a.start)} · ${nameOf(a)} · encontro ${a.sessionNo}`}
                          className={`absolute inset-y-1 overflow-hidden rounded-lg px-2 text-left text-[0.72rem] font-semibold leading-tight shadow-sm ring-gold focus-visible:ring-2 ${tone[a.status] ?? "bg-paper-deep"}`}
                          style={{ left: `${pos(a.start)}%`, width: `max(${len}%, 4.5rem)` }}
                        >
                          <span className="block tabular">{hhmm(a.start)}</span>
                          <span className="block truncate font-normal">{nameOf(a).split(" ")[0]}</span>
                        </button>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
            {nowPos > 0 && nowPos < 100 && (
              <div aria-hidden className="pointer-events-none absolute bottom-0 top-5 ml-28" style={{ left: 0, right: 0 }}>
                <span className="absolute inset-y-0 w-0.5 rounded-full bg-gold" style={{ left: `calc(${nowPos}% - 1px)` }}>
                  <span className="absolute -left-[3px] -top-1 h-2 w-2 rounded-full bg-gold" />
                </span>
              </div>
            )}
          </div>
          <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-soft">
            <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-emerald" />Confirmado</span>
            <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-gold" />Aguardando aprovação</span>
            <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-emerald-soft" />Realizado</span>
            <span className="flex items-center gap-1.5"><i className="h-0.5 w-3 bg-gold" />Agora</span>
          </p>
        </div>
      )}
    </Panel>
  );
}

/** O que precisa de uma decisão: aprovações, alertas de risco, Pix parados e clientes sem horário. */
function Queue({ now, go, openEnrollment }: { now: Date; go: (s: SectionId) => void; openEnrollment: (id: string) => void }) {
  const db = useDB();
  const enr = (id: string) => db.enrollments.find((e) => e.id === id);
  type Item = { id: string; title: string; text: string; tone?: "alerta"; act: () => void };
  const items: Item[] = [];
  db.alerts.filter((a) => !a.handled).forEach((a) => items.push({
    id: a.id, tone: "alerta", title: "Alerta de risco", text: `${enr(a.enrollmentId)?.clientName ?? "Cliente"} escreveu algo que pede atenção.`, act: () => openEnrollment(a.enrollmentId),
  }));
  const ap = db.approvals.filter((a) => a.status === "pendente");
  if (ap.length) items.push({ id: "apr", title: `${ap.length} aprovaç${ap.length === 1 ? "ão" : "ões"} esperando`, text: ap.slice(0, 2).map((a) => enr(a.enrollmentId)?.clientName).filter(Boolean).join(", "), act: () => go("aprovacoes") });
  const stuck = db.payments.filter((p) => (p.status === "pendente" || p.status === "aguardando_confirmacao") && now.getTime() - new Date(p.createdAt).getTime() > 6 * 3600_000);
  if (stuck.length) items.push({ id: "pay", title: `${stuck.length} pagamento${stuck.length === 1 ? "" : "s"} parado${stuck.length === 1 ? "" : "s"}`, text: "Pendentes há mais de 6 horas.", act: () => go("pagamentos") });
  const idle = db.enrollments.filter((e) => e.status === "ativa" && creditsOf(db, e) > 0 && !apptsOf(db, e.id).some((a) => ["confirmado", "aguardando_aprovacao"].includes(a.status) && parseLocal(a.start) > now));
  idle.slice(0, 4).forEach((e) => items.push({ id: `idle-${e.id}`, title: "Sem próximo encontro", text: `${e.clientName} tem ${creditsOf(db, e)} crédito${creditsOf(db, e) === 1 ? "" : "s"} e nada agendado.`, act: () => openEnrollment(e.id) }));

  return (
    <Panel title="Precisa de você" action={<span className="tabular text-sm text-ink-soft">{items.length}</span>}>
      {items.length === 0 ? (
        <div className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-2xl bg-emerald-soft/50 p-6 text-center">
          <CircleCheckBig size={26} className="text-ok" aria-hidden />
          <p className="font-medium text-emerald">Tudo em dia.</p>
          <p className="text-sm text-ink-soft">Nenhuma aprovação, alerta ou pagamento parado.</p>
        </div>
      ) : (
        <ul className="-mx-2 max-h-[19rem] space-y-1 overflow-y-auto">
          {items.map((i) => (
            <li key={i.id}>
              <button onClick={i.act} className="flex w-full items-start gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-paper-deep/70">
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${i.tone === "alerta" ? "bg-danger" : "bg-gold"}`} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className={`block text-sm font-semibold ${i.tone === "alerta" ? "text-danger" : "text-emerald"}`}>{i.title}</span>
                  <span className="block truncate text-sm text-ink-soft">{i.text}</span>
                </span>
                <ChevronRight size={16} className="mt-1 shrink-0 text-ink-soft" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/* ———————————————————————— Agenda ———————————————————————— */

function AgendaView({ openEnrollment }: { openEnrollment: (id: string) => void }) {
  const db = useDB();
  const [now] = useState(() => new Date());
  const [who, setWho] = useState("todas");
  const [range, setRange] = useState<"proximos" | "passados">("proximos");
  const from = range === "proximos" ? startOfDay(now) : addDays(startOfDay(now), -14);
  const to = range === "proximos" ? addDays(startOfDay(now), 15) : addDays(startOfDay(now), 1);
  const list = db.appointments
    .filter((a) => a.enrollmentId !== "busy" && a.status !== "remarcado" && (who === "todas" || a.therapistId === who))
    .filter((a) => { const d = parseLocal(a.start); return d >= from && d < to; })
    .sort((a, b) => (range === "proximos" ? a.start.localeCompare(b.start) : b.start.localeCompare(a.start)));
  const days = new Map<string, Appointment[]>();
  list.forEach((a) => days.set(a.start.slice(0, 10), [...(days.get(a.start.slice(0, 10)) ?? []), a]));
  const enr = (id: string) => db.enrollments.find((e) => e.id === id);
  const prog = (e?: Enrollment) => db.programs.find((p) => p.id === e?.programId)?.name ?? "";
  const th = (id: string) => db.therapists.find((t) => t.id === id);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segments label="Período" value={range} onChange={setRange} options={[{ v: "proximos", l: "Próximos 14 dias" }, { v: "passados", l: "Últimos 14 dias" }]} />
        <div className="flex items-center gap-2">
          <label htmlFor="ag-who" className="text-sm text-ink-soft">Psicanalista</label>
          <select id="ag-who" className="field h-10! min-h-0! w-auto! py-0!" value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="todas">Todas</option>
            {db.therapists.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
      </div>
      {days.size === 0 ? (
        <Empty>{range === "proximos" ? "Nenhum encontro marcado nos próximos 14 dias." : "Nenhum encontro nos últimos 14 dias."}</Empty>
      ) : (
        [...days.entries()].map(([k, appts]) => (
          <section key={k} aria-labelledby={`d-${k}`}>
            <h2 id={`d-${k}`} className="mb-2 flex items-baseline gap-2 font-sans! text-sm font-semibold text-emerald">
              {dayLabel(parseLocal(`${k}T12:00`), now)}
              <span className="tabular font-normal text-ink-soft">{appts.length}</span>
            </h2>
            <ul className="divide-y divide-line overflow-hidden rounded-[18px] border border-line bg-white/55">
              {appts.map((a) => {
                const e = enr(a.enrollmentId);
                return (
                  <li key={a.id}>
                    <button onClick={() => openEnrollment(a.enrollmentId)} className="grid w-full grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 px-4 py-3 text-left hover:bg-paper-deep/50 sm:grid-cols-[4rem_minmax(0,1.4fr)_minmax(0,1fr)_auto]">
                      <span className="tabular font-semibold text-emerald">{hhmm(a.start)}</span>
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{e?.clientName ?? "Cliente"}</span>
                        <span className="block truncate text-xs text-ink-soft">{prog(e)} · encontro {a.sessionNo}</span>
                      </span>
                      <span className="hidden min-w-0 truncate text-sm text-ink-soft sm:block">{th(a.therapistId)?.name}</span>
                      <span className="col-start-2 flex items-center gap-2 sm:col-start-auto">
                        {a.meetUrl && a.status === "confirmado" && <Video size={16} className="text-emerald-lift" aria-label="Com link do Meet" />}
                        <StatusChip kind="apt" status={a.status} />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}

/* ———————————————————————— Aprovações ———————————————————————— */

const kindLabel: Record<Approval["kind"], string> = {
  horario_noturno: "Horário a partir das 19h",
  pix_direto: "Pix direto na chave",
  remarcacao_fora_prazo: "Remarcação fora do prazo",
};
const kindHelp: Record<Approval["kind"], string> = {
  horario_noturno: "Aprovar confirma o encontro e avisa o cliente. Recusar devolve o crédito.",
  pix_direto: "Confira o valor no extrato antes de aprovar: a matrícula é liberada na hora.",
  remarcacao_fora_prazo: "Aprovar muda o horário. Recusar mantém o horário original.",
};

function Approvals() {
  const db = useDB();
  const actor = db.session?.name ?? "admin";
  const [busy, setBusy] = useState<string | null>(null);
  const list = db.approvals.filter((a) => a.status === "pendente");
  const history = db.approvals.filter((a) => a.status !== "pendente").slice(0, 12);
  const detail = (a: Approval) => {
    if (a.kind === "pix_direto") {
      const p = db.payments.find((x) => x.id === a.refId);
      return p ? `${brl(p.amountCents)} na chave Pix` : "";
    }
    const ap = db.appointments.find((x) => x.id === a.refId);
    if (!ap) return "";
    return a.kind === "remarcacao_fora_prazo" && a.payload ? `Encontro ${ap.sessionNo}: de ${fmtShort(ap.start)} para ${fmtShort(a.payload)}` : `Encontro ${ap.sessionNo}: ${fmtShort(ap.start)}`;
  };
  async function decide(a: Approval, ok: boolean) {
    setBusy(a.id);
    const r = await actions.resolveApproval(a.id, ok, actor);
    setBusy(null);
    if (!r.ok) window.alert(r.error ?? "Não foi possível registrar a decisão.");
  }
  return (
    <div className="space-y-8">
      {list.length === 0 ? (
        <Empty>Nada esperando aprovação. Pedidos de horário noturno, Pix direto e remarcação fora do prazo aparecem aqui.</Empty>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {list.map((a) => {
            const en = db.enrollments.find((e) => e.id === a.enrollmentId);
            return (
              <li key={a.id} className="flex flex-col rounded-[20px] border border-gold/60 bg-gold-pale/30 p-5">
                <div className="flex items-start gap-3">
                  <Initials name={en?.clientName ?? "?"} />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-emerald">{kindLabel[a.kind]}</p>
                    <p className="text-sm">{en?.clientName} · {detail(a)}</p>
                    <p className="mt-1 text-xs text-ink-soft">Pedido em {new Date(a.createdAt).toLocaleString("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</p>
                  </div>
                </div>
                <p className="mt-3 text-xs text-ink-soft">{kindHelp[a.kind]}</p>
                <div className="mt-4 flex gap-2">
                  <button className="btn btn-primary btn-sm flex-1" disabled={busy === a.id} onClick={() => decide(a, true)}>Aprovar</button>
                  <button className="btn btn-ghost btn-sm flex-1 text-danger" disabled={busy === a.id} onClick={() => decide(a, false)}>Recusar</button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {history.length > 0 && (
        <Panel title="Decididas recentemente">
          <ul className="divide-y divide-line text-sm">
            {history.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span>{kindLabel[a.kind]} · {db.enrollments.find((e) => e.id === a.enrollmentId)?.clientName}</span>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${a.status === "aprovado" ? "bg-emerald-soft text-emerald" : "bg-[#f6e3e3] text-danger"}`}>{a.status === "aprovado" ? "Aprovada" : "Recusada"}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}

/* ———————————————————————— Matrículas ———————————————————————— */

function exportCsv(rows: string[][], file: string) {
  const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n");
  const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = file;
  a.click();
  URL.revokeObjectURL(url);
}

/** Lista longa em páginas: mostra `size` itens e um botão para carregar mais (a tela não desenha centenas de linhas de uma vez). */
function usePaged<T>(list: T[], size = 30) {
  const [n, setN] = useState(size);
  const more = list.length - n;
  const button = more > 0 ? (
    <div className="mt-4 flex justify-center">
      <button type="button" className="btn btn-ghost btn-sm text-emerald" onClick={() => setN((x) => x + size)}>
        Mostrar mais {Math.min(size, more)} <span className="text-ink-soft">({more} restantes)</span>
      </button>
    </div>
  ) : null;
  return { items: list.slice(0, n), button };
}

type EnrFilter = "todas" | Enrollment["status"];

function Enrollments({ openId, setOpenId }: { openId: string | null; setOpenId: (id: string | null) => void }) {
  const db = useDB();
  const [q, setQ] = useState("");
  const [st, setSt] = useState<EnrFilter>("todas");
  const [prog, setProg] = useState("todos");
  const [linkOpen, setLinkOpen] = useState(false);
  const term = norm(q.trim());
  const count = (s: EnrFilter) => db.enrollments.filter((e) => s === "todas" || e.status === s).length;
  const list = db.enrollments.filter((e) =>
    (st === "todas" || e.status === st) && (prog === "todos" || e.programId === prog) &&
    (!term || norm(`${e.clientName} ${e.clientEmail} ${e.partner?.name ?? ""}`).includes(term)));
  const page = usePaged(list);
  const progName = (id: string) => db.programs.find((p) => p.id === id)?.name ?? "";
  const thName = (id: string) => db.therapists.find((t) => t.id === id)?.name ?? "";
  const alertsOf = (id: string) => db.alerts.filter((a) => a.enrollmentId === id && !a.handled).length;
  const open = openId ? db.enrollments.find((e) => e.id === openId) : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-56 flex-1 sm:max-w-sm">
          <Search size={16} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
          <label htmlFor="enr-q" className="sr-only">Filtrar por nome ou e-mail</label>
          <input id="enr-q" type="search" className="field h-11 pl-9!" placeholder="Filtrar por nome ou e-mail" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <label htmlFor="enr-prog" className="sr-only">Programa</label>
        <select id="enr-prog" className="field h-11 w-auto! py-0!" value={prog} onChange={(e) => setProg(e.target.value)}>
          <option value="todos">Todos os programas</option>
          {db.programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <button className="btn btn-primary btn-sm ml-auto" onClick={() => setLinkOpen((v) => !v)} aria-expanded={linkOpen}>
          <Link2 size={16} aria-hidden /> Gerar link de matrícula
        </button>
        <button
          className="btn btn-ghost btn-sm text-emerald"
          onClick={() => exportCsv(
            [["Cliente", "E-mail", "Telefone", "Programa", "Psicanalista", "Status", "Créditos disponíveis", "Criada em"],
              ...list.map((e) => [e.clientName, e.clientEmail, e.phone, progName(e.programId), thName(e.therapistId), CHIP.enr[e.status]?.[0] ?? e.status, String(creditsOf(db, e)), e.createdAt.slice(0, 10)])],
            "matriculas-aurora.csv")}
        >
          <Download size={16} aria-hidden /> Exportar {list.length}
        </button>
      </div>
      {linkOpen && <LinkMatricula onClose={() => setLinkOpen(false)} />}
      <Segments label="Status da matrícula" value={st} onChange={setSt} options={[
        { v: "todas", l: "Todas", n: count("todas") }, { v: "ativa", l: "Ativas", n: count("ativa") },
        { v: "aguardando_pagamento", l: "Aguardando pagamento", n: count("aguardando_pagamento") },
        { v: "concluida", l: "Concluídas", n: count("concluida") }, { v: "cancelada", l: "Canceladas", n: count("cancelada") },
      ]} />

      {list.length === 0 ? (
        <Empty>{db.enrollments.length === 0 ? "Nenhuma matrícula ainda. Elas aparecem aqui assim que alguém faz o checkout." : "Nenhuma matrícula com esses filtros."}</Empty>
      ) : (
        <div className="overflow-hidden rounded-[20px] border border-line bg-white/55">
          <table className="w-full text-left text-sm">
            <thead className="hidden border-b border-line bg-paper-deep/50 text-xs text-ink-soft md:table-header-group">
              <tr>
                <th className="px-4 py-3 font-semibold">Cliente</th>
                <th className="px-3 py-3 font-semibold">Programa</th>
                <th className="px-3 py-3 font-semibold">Jornada</th>
                <th className="px-3 py-3 text-right font-semibold">Créditos</th>
                <th className="px-3 py-3 font-semibold">Status</th>
                <th className="w-8 px-3 py-3"><span className="sr-only">Abrir</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {page.items.map((e) => {
                const done = apptsOf(db, e.id).filter((a) => a.status === "realizado").length;
                const total = e.creditsTotal + e.creditAdjust;
                const al = alertsOf(e.id);
                return (
                  <tr key={e.id} onClick={() => setOpenId(e.id)} className={`cursor-pointer align-middle transition-colors hover:bg-paper-deep/50 ${openId === e.id ? "bg-paper-deep/70" : ""}`}>
                    <td className="px-4 py-3">
                      <button className="flex min-w-0 items-center gap-3 text-left" onClick={(ev) => { ev.stopPropagation(); setOpenId(e.id); }}>
                        <Initials name={e.clientName} />
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5 font-semibold">
                            <span className="truncate">{e.clientName}{e.partner && <span className="font-normal text-ink-soft"> + {e.partner.name.split(" ")[0]}</span>}</span>
                            {al > 0 && <AlertTriangle size={15} className="shrink-0 text-danger" aria-label={`${al} alerta(s) de risco`} />}
                          </span>
                          <span className="block truncate text-xs text-ink-soft">{e.clientEmail}</span>
                          <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-soft md:hidden">{progName(e.programId)} <StatusChip kind="enr" status={e.status} /></span>
                        </span>
                      </button>
                    </td>
                    <td className="hidden px-3 py-3 md:table-cell">
                      <span className="block truncate">{progName(e.programId)}</span>
                      <span className="block truncate text-xs text-ink-soft">{thName(e.therapistId)}</span>
                    </td>
                    <td className="hidden px-3 py-3 md:table-cell">
                      <span className="flex items-center gap-2">
                        <span className="h-1.5 w-20 overflow-hidden rounded-full bg-paper-deep"><span className="block h-full rounded-full bg-emerald-lift" style={{ width: `${total ? Math.min(100, (done / total) * 100) : 0}%` }} /></span>
                        <span className="tabular text-xs text-ink-soft">{done}/{total}</span>
                      </span>
                    </td>
                    <td className="tabular hidden px-3 py-3 text-right font-semibold md:table-cell">{creditsOf(db, e)}</td>
                    <td className="hidden px-3 py-3 md:table-cell"><StatusChip kind="enr" status={e.status} /></td>
                    <td className="px-3 py-3 text-ink-soft"><ChevronRight size={16} aria-hidden /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {page.button}
      {open && <EnrollmentDrawer e={open} onClose={() => setOpenId(null)} />}
    </div>
  );
}

/** Ficha da matrícula num painel lateral: dados, jornada, pagamentos e ações. */
function EnrollmentDrawer({ e, onClose }: { e: Enrollment; onClose: () => void }) {
  const db = useDB();
  const actor = db.session?.name ?? "admin";
  const ref = useRef<HTMLDivElement>(null);
  const [delta, setDelta] = useState(1);
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const h = (ev: KeyboardEvent) => { if (ev.key === "Escape") onClose(); };
    addEventListener("keydown", h);
    document.body.style.overflow = "hidden";
    return () => { removeEventListener("keydown", h); document.body.style.overflow = ""; prev?.focus?.(); };
  }, [onClose]);
  const prog = db.programs.find((p) => p.id === e.programId);
  const th = db.therapists.find((t) => t.id === e.therapistId);
  const appts = apptsOf(db, e.id).sort((a, b) => a.start.localeCompare(b.start));
  const pays = db.payments.filter((p) => p.enrollmentId === e.id);
  const alerts = db.alerts.filter((a) => a.enrollmentId === e.id && !a.handled);
  const total = e.creditsTotal + e.creditAdjust;
  const phone = e.phone.replace(/\D/g, "");

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby="drawer-title">
      <button className="absolute inset-0 bg-emerald-deep/40" aria-label="Fechar ficha" onClick={onClose} />
      <div ref={ref} tabIndex={-1} className="absolute inset-y-0 right-0 flex w-full max-w-xl flex-col bg-paper shadow-[-20px_0_60px_-20px_rgba(6,28,22,.45)] outline-none">
        <div className="flex items-start gap-4 border-b border-line px-6 py-5">
          <Initials name={e.clientName} size="h-12 w-12 text-base" />
          <div className="min-w-0 flex-1">
            <h2 id="drawer-title" className="font-display text-[1.9rem] leading-tight text-emerald">{e.clientName}</h2>
            <p className="truncate text-sm text-ink-soft">{e.clientEmail}{e.phone && ` · ${e.phone}`}</p>
            <div className="mt-2 flex flex-wrap gap-2"><StatusChip kind="enr" status={e.status} />{e.partner && <span className="rounded-full bg-paper-deep px-2.5 py-0.5 text-xs">Casal com {e.partner.name} ({e.partner.status})</span>}</div>
          </div>
          <button className="grid h-11 w-11 shrink-0 place-items-center rounded-xl hover:bg-paper-deep" aria-label="Fechar ficha" onClick={onClose}><X size={20} aria-hidden /></button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {alerts.length > 0 && (
            <div role="alert" className="rounded-2xl border border-danger/40 bg-[#fbeeee] p-4 text-sm">
              <p className="flex items-center gap-2 font-semibold text-danger"><AlertTriangle size={16} aria-hidden /> {alerts.length} alerta{alerts.length === 1 ? "" : "s"} de risco sem tratamento</p>
              <p className="mt-1 text-ink">Leia o check-in ou a mensagem com a psicanalista e registre o contato.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link href={`/terapeuta/paciente/${e.id}`} className="btn btn-ghost btn-sm text-danger">Abrir no consultório</Link>
                <button className="btn btn-ghost btn-sm text-ink-soft" onClick={() => alerts.forEach((a) => actions.handleAlert(a.id))}>Marcar como tratado</button>
              </div>
            </div>
          )}

          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <div><dt className="text-xs text-ink-soft">Programa</dt><dd className="font-medium">{prog?.name}</dd></div>
            <div><dt className="text-xs text-ink-soft">Psicanalista</dt><dd className="font-medium">{th?.name}</dd></div>
            <div><dt className="text-xs text-ink-soft">Créditos disponíveis</dt><dd className="tabular font-medium">{creditsOf(db, e)} de {total}</dd></div>
            <div><dt className="text-xs text-ink-soft">Valor</dt><dd className="tabular font-medium">{brl(e.priceCents)}</dd></div>
            <div><dt className="text-xs text-ink-soft">Matrícula em</dt><dd className="tabular font-medium">{new Date(e.createdAt).toLocaleDateString("pt-BR")}</dd></div>
            <div><dt className="text-xs text-ink-soft">CPF</dt><dd className="tabular font-medium">{e.cpfMasked || "—"}</dd></div>
          </dl>

          <ValorCombinado en={e} />

          <div className="flex flex-wrap gap-2">
            {phone && <a className="btn btn-ghost btn-sm text-emerald" href={`https://wa.me/55${phone}`} target="_blank" rel="noopener"><MessageCircle size={15} aria-hidden /> WhatsApp</a>}
            {db.session?.real && (
              <button className="btn btn-ghost btn-sm text-emerald" onClick={() => downloadPost("/api/anamnese", { op: "pdf", enrollmentId: e.id }, "anamnese.pdf").catch((x) => setMsg(x.message))}>
                <Download size={15} aria-hidden /> Ficha de anamnese
              </button>
            )}
          </div>

          <section>
            <h3 className="mb-2 text-[1.3rem] leading-tight text-emerald">Jornada</h3>
            {appts.length === 0 ? <p className="text-sm text-ink-soft">Nenhum encontro agendado ainda.</p> : (
              <ol className="relative space-y-2 border-l border-line pl-5">
                {appts.map((a) => (
                  <li key={a.id} className="relative text-sm">
                    <span aria-hidden className={`absolute -left-[1.62rem] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-paper ${a.status === "realizado" ? "bg-emerald" : a.status === "falta" ? "bg-danger" : "bg-gold"}`} />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span><span className="font-medium">Encontro {a.sessionNo}</span> <span className="tabular text-ink-soft">· {fmtShort(a.start)}</span></span>
                      <StatusChip kind="apt" status={a.status} />
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section>
            <h3 className="mb-2 text-[1.3rem] leading-tight text-emerald">Pagamentos</h3>
            {pays.length === 0 ? <p className="text-sm text-ink-soft">Nenhum pagamento registrado.</p> : (
              <ul className="divide-y divide-line rounded-2xl border border-line">
                {pays.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                    <span><span className="font-medium">{p.method === "cartao" ? `Cartão${p.installments > 1 ? ` · ${p.installments} mensalidades` : ""}` : p.method === "pix" ? "Pix" : "Pix direto"}</span><span className="block text-xs text-ink-soft">{new Date(p.createdAt).toLocaleDateString("pt-BR")}</span></span>
                    <span className="flex items-center gap-3"><span className="tabular">{brl(p.amountCents)}</span><StatusChip kind="pay" status={p.status} /></span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <h3 className="mb-2 text-[1.3rem] leading-tight text-emerald">Ajustar créditos</h3>
            <form
              className="grid gap-3 rounded-2xl bg-paper-deep/60 p-4 sm:grid-cols-[7rem_1fr_auto] sm:items-end"
              onSubmit={async (ev) => {
                ev.preventDefault();
                if (!reason.trim() || delta === 0) return;
                const r = await actions.adjustCredits(e.id, delta, reason.trim(), actor);
                setMsg(r.ok ? `Créditos ajustados em ${delta > 0 ? "+" : ""}${delta}.` : r.error ?? "Não foi possível ajustar.");
                if (r.ok) setReason("");
              }}
            >
              <div>
                <label className="label" htmlFor="adj-d">Créditos (+/−)</label>
                <input id="adj-d" type="number" className="field tabular" value={delta} onChange={(x) => setDelta(Number(x.target.value))} />
              </div>
              <div>
                <label className="label" htmlFor="adj-r">Motivo (fica no registro)</label>
                <input id="adj-r" className="field" value={reason} onChange={(x) => setReason(x.target.value)} placeholder="Ex.: encontro extra de cortesia" />
              </div>
              <button className="btn btn-primary btn-sm h-12" disabled={!reason.trim() || delta === 0}>Salvar ajuste</button>
            </form>
            {msg && <p role="status" className="mt-2 text-sm text-emerald">{msg}</p>}
          </section>
        </div>
      </div>
    </div>
  );
}

/* ———————————————————————— Pagamentos ———————————————————————— */

type PayFilter = "todos" | Payment["status"];

function Payments({ openEnrollment }: { openEnrollment: (id: string) => void }) {
  const db = useDB();
  const [now] = useState(() => new Date());
  const [st, setSt] = useState<PayFilter>("todos");
  const [method, setMethod] = useState("todos");
  const [busy, setBusy] = useState<string | null>(null);
  const thisM = monthKey(now.toISOString());
  const nameOf = new Map(db.enrollments.map((e) => [e.id, e.clientName]));
  const inMonth = db.payments.filter((p) => monthKey(p.createdAt) === thisM);
  const sum = (l: Payment[]) => l.reduce((s, p) => s + p.amountCents, 0);
  const received = inMonth.filter((p) => p.status === "aprovado");
  const pending = db.payments.filter((p) => p.status === "pendente" || p.status === "aguardando_confirmacao");
  const refunded = inMonth.filter((p) => p.status === "estornado");
  const count = (s: PayFilter) => db.payments.filter((p) => s === "todos" || p.status === s).length;
  const list = db.payments
    .filter((p) => (st === "todos" || p.status === st) && (method === "todos" || p.method === method))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const page = usePaged(list);

  async function refund(p: Payment) {
    if (!confirm(`Estornar ${brl(p.amountCents)} de ${nameOf.get(p.enrollmentId) ?? "cliente"}? A matrícula é cancelada e o valor volta para o cliente pelo Mercado Pago.`)) return;
    setBusy(p.id);
    const r = await actions.refundPayment(p.id);
    setBusy(null);
    if (!r.ok) window.alert(r.error ?? "Não foi possível estornar.");
  }

  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-[22px] border border-line bg-line sm:grid-cols-3">
        <Kpi label={`Recebido em ${MONTHS[now.getMonth()]}`} value={brl(sum(received))} note={`${received.length} pagamento${received.length === 1 ? "" : "s"} · líquido ${brl(received.reduce((s, p) => s + net(p), 0))}`} tone="up" />
        <Kpi label="Aguardando" value={brl(sum(pending))} note={`${pending.length} cobrança${pending.length === 1 ? "" : "s"} em aberto`} />
        <Kpi label={`Estornado em ${MONTHS[now.getMonth()]}`} value={brl(sum(refunded))} note={`${refunded.length} estorno${refunded.length === 1 ? "" : "s"}`} tone={refunded.length ? "down" : undefined} />
      </dl>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segments label="Status do pagamento" value={st} onChange={setSt} options={[
          { v: "todos", l: "Todos", n: count("todos") }, { v: "aprovado", l: "Aprovados", n: count("aprovado") },
          { v: "pendente", l: "Pendentes", n: count("pendente") }, { v: "estornado", l: "Estornados", n: count("estornado") }, { v: "expirado", l: "Expirados", n: count("expirado") },
        ]} />
        <div className="flex items-center gap-2">
          <label htmlFor="pay-m" className="sr-only">Forma de pagamento</label>
          <select id="pay-m" className="field h-10! min-h-0! w-auto! py-0!" value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="todos">Pix e cartão</option>
            <option value="pix">Pix</option>
            <option value="cartao">Cartão</option>
            <option value="pix_direto">Pix direto</option>
          </select>
          <button className="btn btn-ghost btn-sm text-emerald" onClick={() => exportCsv(
            [["Data", "Cliente", "Forma", "Parcelas", "Valor", "Taxa", "Líquido", "Status", "ID no gateway"],
              ...list.map((p) => [p.createdAt.slice(0, 10), nameOf.get(p.enrollmentId) ?? "", p.method, String(p.installments), (p.amountCents / 100).toFixed(2).replace(".", ","), (p.feeCents / 100).toFixed(2).replace(".", ","), (net(p) / 100).toFixed(2).replace(".", ","), p.status, p.externalId])],
            "pagamentos-aurora.csv")}>
            <Download size={16} aria-hidden /> CSV
          </button>
        </div>
      </div>

      {list.length > 0 && (
        // Celular: um cartão por pagamento, sem tabela para rolar de lado.
        <ul className="divide-y divide-line overflow-hidden rounded-[20px] border border-line bg-white/55 sm:hidden">
          {page.items.map((p) => (
            <li key={p.id} className="px-4 py-3.5">
              <div className="flex items-start justify-between gap-3">
                <button className="min-h-11 min-w-0 text-left" onClick={() => openEnrollment(p.enrollmentId)}>
                  <span className="block truncate font-semibold text-ink">{nameOf.get(p.enrollmentId) ?? "—"}</span>
                  <span className="block text-sm text-ink-soft">
                    {new Date(p.createdAt).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })} · {p.method === "cartao" ? "Cartão" : p.method === "pix" ? "Pix" : "Pix direto"}
                    {p.installments > 1 && ` · ${p.installments}x`}
                  </span>
                </button>
                <span className="text-right">
                  <span className="tabular block font-semibold text-emerald">{brl(p.amountCents)}</span>
                  <span className="tabular block text-xs text-ink-soft">líquido {brl(net(p))}</span>
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <StatusChip kind="pay" status={p.status} />
                {p.status === "aprovado" && <button className="btn btn-ghost btn-sm text-danger" disabled={busy === p.id} onClick={() => refund(p)}>{busy === p.id ? "Estornando…" : "Estornar"}</button>}
                {p.status === "pendente" && !db.session?.real && <button className="btn btn-ghost btn-sm text-emerald" onClick={() => actions.renewPix(p.id)}>Reenviar cobrança</button>}
              </div>
              {p.externalId && <span className="tabular mt-1 block text-xs text-ink-soft">MP {p.externalId.replace(/^mp-?/, "")}</span>}
            </li>
          ))}
        </ul>
      )}
      {list.length === 0 ? <Empty>{db.payments.length === 0 ? "Nenhum pagamento ainda." : "Nenhum pagamento com esses filtros."}</Empty> : (
        <div className="hidden overflow-x-auto rounded-[20px] border border-line bg-white/55 sm:block">
          <table className="w-full min-w-[44rem] text-left text-sm">
            <thead className="border-b border-line bg-paper-deep/50 text-xs text-ink-soft">
              <tr>
                <th className="px-4 py-3 font-semibold">Data</th>
                <th className="px-3 py-3 font-semibold">Cliente</th>
                <th className="px-3 py-3 font-semibold">Forma</th>
                <th className="px-3 py-3 text-right font-semibold">Valor</th>
                <th className="px-3 py-3 text-right font-semibold">Líquido</th>
                <th className="px-3 py-3 font-semibold">Status</th>
                <th className="px-3 py-3"><span className="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {page.items.map((p) => (
                <tr key={p.id} className="hover:bg-paper-deep/40">
                  <td className="tabular px-4 py-3 text-ink-soft">{new Date(p.createdAt).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })}</td>
                  <td className="px-3 py-3">
                    <button className="font-medium hover:underline" onClick={() => openEnrollment(p.enrollmentId)}>{nameOf.get(p.enrollmentId) ?? "—"}</button>
                    {p.externalId && <span className="tabular block text-xs text-ink-soft">MP {p.externalId.replace(/^mp-?/, "")}</span>}
                  </td>
                  <td className="px-3 py-3">{p.method === "cartao" ? "Cartão" : p.method === "pix" ? "Pix" : "Pix direto"}{p.installments > 1 && <span className="text-ink-soft"> · {p.installments}x</span>}</td>
                  <td className="tabular px-3 py-3 text-right">{brl(p.amountCents)}</td>
                  <td className="tabular px-3 py-3 text-right text-ink-soft">{brl(net(p))}</td>
                  <td className="px-3 py-3"><StatusChip kind="pay" status={p.status} /></td>
                  <td className="px-3 py-3 text-right">
                    {p.status === "aprovado" && <button className="btn btn-ghost btn-sm text-danger" disabled={busy === p.id} onClick={() => refund(p)}>{busy === p.id ? "Estornando…" : "Estornar"}</button>}
                    {p.status === "pendente" && !db.session?.real && <button className="btn btn-ghost btn-sm text-emerald" onClick={() => actions.renewPix(p.id)}>Reenviar cobrança</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {page.button}
    </div>
  );
}

/* ———————————————————————— Programas, equipe, configurações e registros ———————————————————————— */

function blankProgram(order: number, trackId: string): Program {
  return {
    id: uid("prog"),
    slug: `novo-programa-${order}`,
    trackId,
    name: "Novo programa",
    tagline: "",
    format: "individual",
    audience: "",
    objectives: [""],
    promise: "",
    priceCents: 180000,
    maxInstallments: 12,
    sessionMinutes: 50,
    active: false,
    order,
    icon: "sprout",
    sessions: Array.from({ length: 8 }, (_, i) => ({ no: i + 1, theme: "", goal: "", task: "", material: "" })),
  };
}

const slugify = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function Programs() {
  const db = useDB();
  const [editing, setEditing] = useState<Program | null>(null);
  const [trackEdit, setTrackEdit] = useState<Track | null>(null);
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState("");
  const done = (m: string) => { setEditing(null); setTrackEdit(null); setMsg(m); setTimeout(() => setMsg(""), 4000); };
  if (editing) return <ProgramEditor key={editing.id} initial={editing} onClose={(m) => (m ? done(m) : setEditing(null))} />;
  if (trackEdit) return <TrackEditor initial={trackEdit} onClose={(m) => (m ? done(m) : setTrackEdit(null))} />;
  const term = q.trim().toLowerCase();
  const list = [...db.programs].sort((a, b) => a.order - b.order).filter((p) => !term || `${p.name} ${p.slug}`.toLowerCase().includes(term));
  const enrolled = (id: string) => db.enrollments.filter((e) => e.programId === id && e.status === "ativa").length;
  return (
    <div className="space-y-8">
      {msg && <p role="status" className="rounded-2xl border border-ok/40 bg-emerald-soft/60 p-4 text-sm font-semibold text-emerald">{msg}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-ink-soft">Nomes, preços, textos e os encontros de cada jornada são editáveis aqui. As mudanças valem no site assim que você salva.</p>
        <button className="btn btn-primary btn-sm" onClick={() => setEditing(blankProgram(db.programs.length + 1, db.tracks[0].id))}>
          <Plus size={16} aria-hidden /> Novo programa
        </button>
      </div>
      <div>
        <label htmlFor="busca-prog" className="sr-only">Buscar programa</label>
        <input id="busca-prog" type="search" className="field sm:max-w-sm" placeholder="Buscar programa…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <ul className="divide-y divide-line border-y border-line">
        {list.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div className="min-w-0">
              <p className="font-display text-2xl text-emerald">{p.name}</p>
              <p className="text-sm text-ink-soft">
                {db.tracks.find((t) => t.id === p.trackId)?.name} · {p.sessions.length} encontros · {brl(p.priceCents)} ·{" "}
                <span className={p.active ? "text-ok" : "text-ink-soft"}>{p.active ? "no site" : "oculto"}</span>
                {enrolled(p.id) > 0 && <> · {enrolled(p.id)} em andamento</>}
                {p.draft && <span className="ml-2 rounded-full bg-gold-pale px-2 py-0.5 text-xs text-gold-deep">texto provisório</span>}
              </p>
            </div>
            <div className="flex flex-wrap gap-1">
              {p.active && <a href={`/programas/${p.slug}`} target="_blank" rel="noopener" className="btn btn-ghost btn-sm text-ink-soft">Ver no site</a>}
              <button className="btn btn-ghost btn-sm text-ink-soft" onClick={() => setEditing({ ...structuredClone(p), id: uid("prog"), slug: `${p.slug}-copia`, name: `${p.name} (cópia)`, active: false, order: db.programs.length + 1 })}>
                Duplicar
              </button>
              <button className="btn btn-ghost btn-sm text-emerald" onClick={() => setEditing(structuredClone(p))}>Editar</button>
            </div>
          </li>
        ))}
        {list.length === 0 && <li className="py-6 text-center text-sm text-ink-soft">Nenhum programa com esse nome.</li>}
      </ul>
      <section>
        <h2 className="text-3xl text-emerald">Trilhas</h2>
        <p className="mt-1 text-sm text-ink-soft">Os grupos que organizam os programas na página inicial.</p>
        <ul className="mt-4 divide-y divide-line border-y border-line">
          {db.tracks.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="font-semibold">{t.name}</p>
                <p className="truncate text-sm text-ink-soft">{t.summary}</p>
              </div>
              <button className="btn btn-ghost btn-sm text-emerald" onClick={() => setTrackEdit(structuredClone(t))}>Editar</button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** Avisa antes de sair da página com alterações não salvas. */
function useUnsavedGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);
}

function TrackEditor({ initial, onClose }: { initial: Track; onClose: (msg?: string) => void }) {
  const [t, setT] = useState(initial);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(t) !== JSON.stringify(initial);
  useUnsavedGuard(dirty);
  return (
    <form className="max-w-2xl space-y-5" onSubmit={async (e) => {
      e.preventDefault();
      if (!t.name.trim()) return setErr("Informe o nome da trilha.");
      setBusy(true);
      const r = await actions.saveTrack({ ...t, name: t.name.trim(), summary: t.summary.trim() });
      setBusy(false);
      if (!r.ok) return setErr(`Não foi possível salvar: ${r.error}`);
      onClose("Trilha salva.");
    }}>
      <h2 className="text-3xl text-emerald">Trilha: {initial.name}</h2>
      <div>
        <label className="label" htmlFor="t-name">Nome</label>
        <input id="t-name" className="field" value={t.name} onChange={(e) => setT({ ...t, name: e.target.value })} />
      </div>
      <div>
        <label className="label" htmlFor="t-sum">Resumo</label>
        <textarea id="t-sum" rows={3} className="field" value={t.summary} onChange={(e) => setT({ ...t, summary: e.target.value })} />
      </div>
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      <div className="flex gap-3">
        <button className="btn btn-primary" disabled={busy || !dirty}>{busy ? "Salvando…" : "Salvar trilha"}</button>
        <button type="button" className="btn btn-ghost text-ink-soft" onClick={() => (!dirty || confirm("Descartar as alterações?")) && onClose()}>Cancelar</button>
      </div>
    </form>
  );
}

function ProgramEditor({ initial, onClose }: { initial: Program; onClose: (msg?: string) => void }) {
  const db = useDB();
  const [p, setP] = useState<Program>(initial);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const isExisting = db.programs.some((x) => x.id === initial.id);
  const active = db.enrollments.filter((e) => e.programId === initial.id && e.status === "ativa").length;
  const dirty = JSON.stringify(p) !== JSON.stringify(initial);
  useUnsavedGuard(dirty);
  const set = <K extends keyof Program>(k: K, v: Program[K]) => setP((x) => ({ ...x, [k]: v }));
  const renumber = (list: Program["sessions"]) => list.map((s, i) => ({ ...s, no: i + 1 }));
  const setS = (i: number, k: "theme" | "goal" | "task" | "material", v: string) =>
    set("sessions", p.sessions.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const move = (i: number, d: -1 | 1) => {
    const list = [...p.sessions];
    [list[i], list[i + d]] = [list[i + d], list[i]];
    set("sessions", renumber(list));
  };
  const removeAt = (i: number) => {
    const s = p.sessions[i];
    if ((s.theme || s.goal || s.task) && !confirm(`Remover o encontro ${s.no}${s.theme ? ` (${s.theme})` : ""}?`)) return;
    set("sessions", renumber(p.sessions.filter((_, j) => j !== i)));
  };
  const T = (label: string, k: "name" | "slug" | "tagline" | "promise", textarea = false, ro = false, hint?: string) => (
    <div>
      <label className="label" htmlFor={`f-${k}`}>{label}</label>
      {textarea ? <textarea id={`f-${k}`} rows={2} className="field" value={p[k]} onChange={(e) => set(k, e.target.value)} /> : <input id={`f-${k}`} className="field" readOnly={ro} value={p[k]} onChange={(e) => set(k, e.target.value)} />}
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
  return (
    <form
      className="space-y-6"
      onSubmit={async (e) => {
        e.preventDefault();
        const slug = slugify(p.slug);
        if (!slug || !p.name.trim()) return setErr("Informe o nome e o endereço do programa.");
        if (!isExisting && db.programs.some((x) => x.slug === slug)) return setErr("Já existe um programa com esse endereço. Troque o endereço.");
        if (p.sessions.length === 0) return setErr("O programa precisa de pelo menos 1 encontro.");
        if (p.sessions.some((s) => !s.theme.trim())) return setErr("Dê um tema a todos os encontros (ou remova os vazios).");
        if (p.priceCents < 500) return setErr("O preço mínimo é R$ 5,00.");
        if (isExisting && active > 0 && p.sessions.length < initial.sessions.length &&
          !confirm(`Há ${active} pessoa(s) fazendo este programa. Reduzir de ${initial.sessions.length} para ${p.sessions.length} encontros muda a jornada delas. Continuar?`)) return;
        setBusy(true);
        const r = await actions.saveProgram({ ...p, id: isExisting ? p.id : slug, draft: false, slug, objectives: p.objectives.map((o) => o.trim()).filter(Boolean), sessions: renumber(p.sessions) });
        setBusy(false);
        if (!r.ok) return setErr(`Não foi possível salvar: ${r.error}`);
        onClose(`“${p.name}” salvo.`);
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-3xl text-emerald">{isExisting ? initial.name : "Novo programa"}</h2>
        {dirty && <span className="rounded-full bg-gold-pale px-3 py-1 text-xs font-semibold text-gold-deep">Alterações não salvas</span>}
      </div>
      {active > 0 && <p className="rounded-2xl border border-gold/50 bg-gold-pale/40 p-4 text-sm">{active} pessoa(s) estão fazendo este programa agora: mudanças nos encontros aparecem na jornada delas.</p>}
      <div className="grid gap-4 md:grid-cols-2">
        {T("Nome comercial", "name")}
        {T("Endereço (slug)", "slug", false, isExisting, isExisting ? "O endereço não muda depois de criado (links já enviados continuam funcionando)." : "Aparece no link: centralaurora.com.br/programas/…")}
      </div>
      {T("Frase de apresentação", "tagline")}
      <div>
        <label className="label" htmlFor="f-aud">Para quem é</label>
        <textarea id="f-aud" rows={2} className="field" value={p.audience} onChange={(e) => set("audience", e.target.value)} />
      </div>
      <div>
        <label className="label" htmlFor="f-obj">Objetivos (um por linha)</label>
        <textarea id="f-obj" rows={4} className="field" value={p.objectives.join("\n")} onChange={(e) => set("objectives", e.target.value.split("\n"))} />
      </div>
      {T("Promessa", "promise", true)}
      <div className="grid gap-4 sm:grid-cols-3 md:grid-cols-7">
        <div className="md:col-span-2">
          <label className="label" htmlFor="f-tr">Trilha</label>
          <select id="f-tr" className="field" value={p.trackId} onChange={(e) => set("trackId", e.target.value)}>
            {db.tracks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="f-fm">Formato</label>
          <select id="f-fm" className="field" value={p.format} onChange={(e) => set("format", e.target.value as Program["format"])}>
            <option value="individual">Individual</option>
            <option value="casal">Casal</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="f-pr">Preço (R$)</label>
          <input id="f-pr" type="number" min={5} step="0.01" className="field tabular" value={p.priceCents / 100} onChange={(e) => set("priceCents", Math.round(Number(e.target.value) * 100))} />
        </div>
        <div>
          <label className="label" htmlFor="f-ip">Mensalidades</label>
          <input id="f-ip" type="number" min={1} max={12} className="field tabular" value={p.maxInstallments} onChange={(e) => set("maxInstallments", Math.min(12, Math.max(1, Number(e.target.value) || 1)))} />
        </div>
        <div>
          <label className="label" htmlFor="f-dm">Minutos</label>
          <input id="f-dm" type="number" min={30} className="field tabular" value={p.sessionMinutes} onChange={(e) => set("sessionMinutes", Number(e.target.value))} />
        </div>
        <div>
          <label className="label" htmlFor="f-ord">Ordem</label>
          <input id="f-ord" type="number" min={1} className="field tabular" value={p.order} onChange={(e) => set("order", Number(e.target.value))} />
        </div>
      </div>
      <p className="-mt-3 text-xs text-ink-soft">
        No site: {p.maxInstallments}x de {brl(Math.ceil(p.priceCents / Math.max(1, p.maxInstallments)))} no cartão · {brl(Math.round(p.priceCents * (1 - (db.settings.pixDiscountPct ?? 0) / 100)))} no Pix.
      </p>
      <div className="flex flex-wrap items-center gap-6">
        <div>
          <label className="label" htmlFor="f-ic">Ícone</label>
          <select id="f-ic" className="field" value={p.icon} onChange={(e) => set("icon", e.target.value as Program["icon"])}>
            {iconKeys.map((k) => <option key={k}>{k}</option>)}
          </select>
        </div>
        <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
          <input type="checkbox" className="h-5 w-5 accent-emerald" checked={p.active} onChange={(e) => set("active", e.target.checked)} /> Visível no site
        </label>
      </div>
      <fieldset>
        <legend className="mb-3 font-display text-2xl text-emerald">Os {p.sessions.length} encontros da jornada</legend>
        <ol className="space-y-4">
          {p.sessions.map((s, i) => (
            <li key={i} className="rounded-2xl border border-line p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="font-display text-3xl text-gold-deep">{s.no}</span>
                <div className="flex gap-1">
                  <button type="button" className="btn btn-ghost btn-sm" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Subir o encontro ${s.no}`}>↑</button>
                  <button type="button" className="btn btn-ghost btn-sm" disabled={i === p.sessions.length - 1} onClick={() => move(i, 1)} aria-label={`Descer o encontro ${s.no}`}>↓</button>
                  <button type="button" className="btn btn-ghost btn-sm text-danger" onClick={() => removeAt(i)} aria-label={`Remover o encontro ${s.no}`}>Remover</button>
                </div>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <div>
                  <label className="label" htmlFor={`s${i}-t`}>Tema</label>
                  <input id={`s${i}-t`} className="field" value={s.theme} onChange={(e) => setS(i, "theme", e.target.value)} />
                </div>
                <div>
                  <label className="label" htmlFor={`s${i}-m`}>Material <span className="font-normal text-ink-soft">(opcional)</span></label>
                  <input id={`s${i}-m`} className="field" value={s.material} onChange={(e) => setS(i, "material", e.target.value)} />
                </div>
                <div>
                  <label className="label" htmlFor={`s${i}-g`}>Objetivo</label>
                  <textarea id={`s${i}-g`} rows={2} className="field" value={s.goal} onChange={(e) => setS(i, "goal", e.target.value)} />
                </div>
                <div>
                  <label className="label" htmlFor={`s${i}-k`}>Tarefa entre encontros</label>
                  <textarea id={`s${i}-k`} rows={2} className="field" value={s.task} onChange={(e) => setS(i, "task", e.target.value)} />
                </div>
              </div>
            </li>
          ))}
        </ol>
        <button type="button" className="btn btn-ghost btn-sm mt-4 text-emerald" onClick={() => set("sessions", renumber([...p.sessions, { no: 0, theme: "", goal: "", task: "", material: "" }]))}>
          <Plus size={16} aria-hidden /> Adicionar encontro
        </button>
      </fieldset>
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      <div className="sticky bottom-0 -mx-4 flex gap-3 border-t border-line bg-paper/95 px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:-mx-8 md:px-8 backdrop-blur">
        <button className="btn btn-primary" disabled={busy || !dirty}>{busy ? "Salvando…" : "Salvar programa"}</button>
        <button type="button" className="btn btn-ghost text-ink-soft" onClick={() => (!dirty || confirm("Descartar as alterações?")) && onClose()}>Cancelar</button>
      </div>
    </form>
  );
}

const WD = [["1", "Seg"], ["2", "Ter"], ["3", "Qua"], ["4", "Qui"], ["5", "Sex"]] as const;

function Team() {
  const db = useDB();
  const [hol, setHol] = useState(db.holidays.join("\n"));
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState("");
  return (
    <div className="space-y-10">
      {db.therapists.map((t) => <TherapistRow key={t.id} t={t} />)}
      <section>
        <h2 className="text-3xl text-emerald">Feriados bloqueados</h2>
        <p className="mt-1 text-sm text-ink-soft">Uma data por linha, no formato AAAA-MM-DD. Nesses dias não há horários na agenda.</p>
        <textarea rows={6} className="field tabular mt-3 max-w-xs" value={hol} onChange={(e) => { setHol(e.target.value); setSaved(false); }} aria-label="Feriados" />
        <div className="mt-3 flex items-center gap-3">
          <button className="btn btn-primary btn-sm" onClick={async () => { const r = await actions.setHolidays(hol.split("\n").map((x) => x.trim()).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x))); setErr(r.ok ? "" : r.error); setSaved(r.ok); }}>Salvar feriados</button>
          {saved && <span role="status" className="text-sm text-ok">Salvo.</span>}
          {err && <span role="alert" className="text-sm text-danger">{err}</span>}
        </div>
      </section>
    </div>
  );
}

function TherapistRow({ t }: { t: Therapist }) {
  const [v, setV] = useState(t);
  const [meet, setMeet] = useState("");
  const [meetOk, setMeetOk] = useState("");
  const real = useDB().session?.real;
  useEffect(() => {
    if (!real) return;
    readMeet(t.email).then(setMeet);
  }, [real, t.email]);
  async function saveMeet() {
    const r = await writeMeet(t.email, meet);
    setMeetOk(r.ok ? "Link salvo." : r.error);
  }
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState("");
  return (
    <section className="rounded-2xl border border-line p-5">
      <h2 className="font-display text-3xl text-emerald">{t.name}</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_auto_auto]">
        <fieldset>
          <legend className="label">Dias de atendimento</legend>
          <div className="flex flex-wrap gap-2">
            {WD.map(([n, l]) => {
              const on = v.weekdays.includes(Number(n));
              return (
                <label key={n} className={`flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-sm ${on ? "border-emerald bg-emerald text-paper" : "border-line"}`}>
                  <input type="checkbox" className="sr-only" checked={on} onChange={() => { setSaved(false); setV({ ...v, weekdays: on ? v.weekdays.filter((d) => d !== Number(n)) : [...v.weekdays, Number(n)].sort() }); }} />
                  {l}
                </label>
              );
            })}
          </div>
        </fieldset>
        <div>
          <label className="label" htmlFor={`s-${t.id}`}>Primeiro horário</label>
          <input id={`s-${t.id}`} type="number" min={6} max={22} className="field tabular w-28" value={v.startHour} onChange={(e) => { setSaved(false); setV({ ...v, startHour: Number(e.target.value) }); }} />
        </div>
        <div>
          <label className="label" htmlFor={`e-${t.id}`}>Último horário</label>
          <input id={`e-${t.id}`} type="number" min={6} max={22} className="field tabular w-28" value={v.endHour} onChange={(e) => { setSaved(false); setV({ ...v, endHour: Number(e.target.value) }); }} />
        </div>
      </div>
      {real && (
        <div className="mt-4">
          <label className="label" htmlFor={`m-${t.id}`}>Link fixo do Google Meet dos encontros</label>
          <div className="flex flex-wrap gap-2">
            <input id={`m-${t.id}`} className="field flex-1" placeholder="https://meet.google.com/abc-defg-hij" value={meet} onChange={(e) => { setMeet(e.target.value); setMeetOk(""); }} />
            <button className="btn btn-ghost btn-sm text-emerald" onClick={saveMeet}>Salvar link</button>
          </div>
          <p className="hint">{meetOk || "Enviado ao cliente em cada encontro confirmado. Sem link, a psicanalista envia manualmente."}</p>
        </div>
      )}
      <div className="mt-4 flex items-center gap-3">
        <button className="btn btn-primary btn-sm" onClick={async () => { const r = await actions.saveTherapist(v); setErr(r.ok ? "" : r.error); setSaved(r.ok); }}>Salvar</button>
        {saved && <span role="status" className="text-sm text-ok">Salvo.</span>}
        {err && <span role="alert" className="text-sm text-danger">{err}</span>}
      </div>
    </section>
  );
}

function SettingsForm() {
  const db = useDB();
  const [s, setS] = useState<Settings>(db.settings);
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState("");
  const num = (k: keyof Settings, label: string, hint?: string, step = 1) => (
    <div>
      <label className="label" htmlFor={`st-${k}`}>{label}</label>
      <input id={`st-${k}`} type="number" step={step} className="field tabular" value={s[k] as number} onChange={(e) => { setSaved(false); setS({ ...s, [k]: Number(e.target.value) }); }} />
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
  const chk = (k: keyof Settings, label: string) => (
    <label className="flex min-h-11 items-center gap-3 text-sm">
      <input type="checkbox" className="h-5 w-5 accent-emerald" checked={s[k] as boolean} onChange={(e) => { setSaved(false); setS({ ...s, [k]: e.target.checked }); }} /> {label}
    </label>
  );
  return (
    <form className="space-y-8" onSubmit={async (e) => { e.preventDefault(); const r = await actions.saveSettings(s); setErr(r.ok ? "" : r.error); setSaved(r.ok); }}>
      <section>
        <h2 className="text-3xl text-emerald">Agenda</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          {num("startHour", "Primeiro horário do dia")}
          {num("endHour", "Último horário do dia")}
          {num("minAdvanceHours", "Antecedência mínima (horas)")}
          {num("approvalFromHour", "Aprovação a partir das (h)")}
          {num("rescheduleDeadlineHours", "Prazo para remarcar/cancelar (h)")}
        </div>
        <div className="mt-3 space-y-1">
          {chk("lateSlotNeedsApproval", "Horários noturnos precisam de aprovação")}
          {chk("lateRescheduleNeedsApproval", "Remarcação fora do prazo vai para aprovação")}
        </div>
      </section>
      <section>
        <h2 className="text-3xl text-emerald">Pagamentos</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          {num("pixExpiryMinutes", "Validade do Pix (min)")}
          {num("pixDiscountPct", "Desconto no Pix (%)", "Aplicado ao preço de tabela no Pix automático.", 1)}
          {num("pixFeePct", "Taxa do Pix (%)", undefined, 0.01)}
          {num("cardFeeBasePct", "Taxa do cartão à vista (%)", undefined, 0.01)}
          {num("cardFeePerInstallmentPct", "Acréscimo por parcela (%)", "Usado no cálculo do valor das parcelas do cartão.", 0.01)}
        </div>
        <div className="mt-3 space-y-1">
          {chk("passFee", "Repassar a taxa de processamento ao cliente")}
          {chk("pixDirectEnabled", "Oferecer Pix direto na chave (sem taxa)")}
          {chk("pixDirectNeedsApproval", "Pix direto precisa de aprovação manual")}
        </div>
        <div className="mt-3 max-w-sm">
          <label className="label" htmlFor="pixkey">Chave Pix do Instituto</label>
          <input id="pixkey" className="field" value={s.pixKey} onChange={(e) => { setSaved(false); setS({ ...s, pixKey: e.target.value }); }} />
        </div>
      </section>
      <section>
        <h2 className="text-3xl text-emerald">Prontuário e WhatsApp</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="wa-adm">WhatsApp que recebe o prontuário completo</label>
            <input id="wa-adm" className="field" value={s.whatsappAdminNumbers ?? ""} onChange={(e) => { setSaved(false); setS({ ...s, whatsappAdminNumbers: e.target.value }); }} placeholder="(21) 97193-2210, (21) 90000-0000" />
            <p className="hint">Separe vários números por vírgula (você e as psicanalistas).</p>
          </div>
          <div>
            <label className="label" htmlFor="wa-pac">O paciente recebe</label>
            <select id="wa-pac" className="field" value={s.prontuarioPatientCopy ?? "resumo"} onChange={(e) => { setSaved(false); setS({ ...s, prontuarioPatientCopy: e.target.value as "resumo" | "completo" }); }}>
              <option value="resumo">A via do paciente (resumo acolhedor e tarefa)</option>
              <option value="completo">O prontuário completo (inclui hipóteses clínicas)</option>
            </select>
          </div>
        </div>
        <div className="mt-3">{chk("prontuarioAutoSend", "Enviar automaticamente pelo WhatsApp assim que o prontuário for gerado")}</div>
        {db.session?.real && <WhatsAppConnect />}
      </section>
      <div className="flex items-center gap-3">
        <button className="btn btn-primary">Salvar configurações</button>
        {saved && <span role="status" className="text-sm text-ok">Salvo.</span>}
        {err && <span role="alert" className="text-sm text-danger">{err}</span>}
      </div>
    </form>
  );
}

function Atendimento() {
  const db = useDB();
  const [loaded, setLoaded] = useState(false);
  if (!db.session?.real) return <p className="rounded-2xl border border-line bg-white/55 p-6 text-sm text-ink-soft">A central de atendimento aparece aqui na conta real.</p>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-ink-soft">
        <p>WhatsApp comercial, e-mail e a IA Aurora. Para receber notificações no PC e no celular, abra o Desk na própria aba e ative em <strong className="text-ink">Configurações › Meu perfil</strong>.</p>
        <a className="btn btn-primary btn-sm" href={DESK_URL} target="_blank" rel="noopener"><ExternalLink size={15} aria-hidden /> Abrir o Desk Aurora</a>
      </div>
      <div className="relative overflow-hidden rounded-[24px] border border-line bg-white" style={{ height: "calc(100dvh - 11rem)", minHeight: "32rem" }}>
        {!loaded && <div className="absolute inset-0 grid place-items-center text-sm text-ink-soft" aria-live="polite">Carregando a central…</div>}
        <iframe title="Central de atendimento comercial" src={DESK_URL} className="h-full w-full border-0" allow="clipboard-write; microphone; notifications" onLoad={() => setLoaded(true)} />
      </div>
    </div>
  );
}

function WhatsAppConnect() {
  const [st, setSt] = useState<{ provider?: string; state?: string; number?: string; qr?: string; error?: string }>({});
  const [test, setTest] = useState("");
  const [msg, setMsg] = useState("");
  const call = async (op: string, extra: object = {}) => {
    const r = await fetch("/api/whatsapp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op, ...extra }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error ?? "Falha");
    return j;
  };
  const refresh = () => call("status").then(setSt).catch((e) => setSt({ error: e.message }));
  useEffect(() => { refresh(); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- só ao abrir
  useEffect(() => {
    if (st.state !== "connecting") return;
    // O QR Code do WhatsApp vence a cada ~20s: a cada consulta, troca pelo mais novo.
    const t = setInterval(() => call("status").then((j) => { if (j.state === "open" || j.qr) setSt(j); }).catch(() => {}), 4000);
    return () => clearInterval(t);
  }, [st.state]);
  const label: Record<string, string> = { open: "Conectado", connecting: "Aguardando leitura do QR Code", close: "Desconectado", sem_instancia: "Ainda não conectado", falhou: "A conexão expirou: clique em Conectar de novo", fora_do_ar: "Serviço fora do ar", desligado: "Não configurado no servidor", externo: "Z-API (gerenciado no painel da Z-API)" };
  return (
    <div className="mt-5 rounded-2xl border border-line p-5">
      <p className="flex items-center gap-2 font-semibold text-emerald"><MessageCircle size={18} aria-hidden /> WhatsApp do Instituto</p>
      <p className="mt-1 text-sm">{st.error ?? label[st.state ?? ""] ?? "Verificando…"}{st.number ? ` · +${st.number}` : ""}</p>
      {st.qr && st.state === "connecting" && (
        <div className="mt-4">
          {/* eslint-disable-next-line @next/next/no-img-element -- QR Code gerado na hora */}
          <img src={st.qr} alt="QR Code para conectar o WhatsApp" className="h-60 w-60 rounded-xl border border-line bg-white p-2" />
          <p className="mt-2 max-w-md text-sm text-ink-soft">No celular do Instituto: WhatsApp → Configurações → Aparelhos conectados → Conectar um aparelho, e aponte para este código. A tela atualiza sozinha.</p>
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {st.state !== "open" && (st.provider === "waha" || st.provider === "evolution") && (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => call("connect").then((j) => setSt({ ...st, ...j })).catch((e) => setMsg(e.message))}>Conectar com QR Code</button>
        )}
        {st.state === "open" && (
          <button type="button" className="btn btn-ghost btn-sm text-danger" onClick={() => { if (window.confirm("Desconectar o WhatsApp do sistema?")) call("logout").then(refresh).catch((e) => setMsg(e.message)); }}>Desconectar</button>
        )}
        <button type="button" className="btn btn-ghost btn-sm text-emerald" onClick={refresh}>Atualizar</button>
      </div>
      {st.state === "open" && (
        <div className="mt-4 flex flex-wrap items-end gap-2">
          <div>
            <label className="label" htmlFor="wa-test">Enviar mensagem de teste para</label>
            <input id="wa-test" className="field" value={test} onChange={(e) => setTest(e.target.value)} placeholder="(21) 90000-0000" />
          </div>
          <button type="button" className="btn btn-ghost btn-sm text-emerald" onClick={() => call("test", { phone: test }).then(() => setMsg("Mensagem enviada.")).catch((e) => setMsg(e.message))}>Testar</button>
        </div>
      )}
      {msg && <p role="status" className="mt-2 text-sm text-gold-deep">{msg}</p>}
    </div>
  );
}

function Logs() {
  const db = useDB();
  const mails = usePaged(db.outbox, 12);
  const audit = usePaged(db.audit, 30);
  return (
    <div className="space-y-10">
      {db.session?.real && <Vitals />}
      <section>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-3xl text-emerald">{db.session?.real ? "E-mails registrados" : "E-mails enviados (simulação)"}</h2>
          {!db.session?.real && <button className="btn btn-ghost btn-sm text-ink-soft" onClick={() => confirm("Voltar tudo para os dados de demonstração? Isso apaga o que foi criado neste navegador.") && actions.resetDemo()}>
            <RotateCcw size={16} aria-hidden /> Restaurar demonstração
          </button>}
        </div>
        <ul className="mt-4 divide-y divide-line border-y border-line text-sm">
          {db.outbox.length === 0 && <li className="py-4 text-ink-soft">Nenhum e-mail ainda.</li>}
          {mails.items.map((m) => (
            <li key={m.id} className="py-3">
              <p className="font-semibold">{m.subject}</p>
              <p className="text-ink-soft">Para {m.to}</p>
              <p className="mt-1 break-words">{m.body}</p>
            </li>
          ))}
        </ul>
        {mails.button}
      </section>
      <section>
        <h2 className="text-3xl text-emerald">Registro de ações</h2>
        <ul className="mt-4 divide-y divide-line border-y border-line text-sm">
          {db.audit.length === 0 && <li className="py-4 text-ink-soft">Nenhuma ação registrada.</li>}
          {audit.items.map((a) => (
            <li key={a.id} className="flex flex-wrap justify-between gap-2 py-2.5">
              <span><strong>{a.action}</strong> · {a.detail}</span>
              <span className="text-ink-soft">{a.actor} · {new Date(a.at).toLocaleString("pt-BR")}</span>
            </li>
          ))}
        </ul>
        {audit.button}
      </section>
    </div>
  );
}


/* Velocidade medida nos aparelhos de quem usa o site (Core Web Vitals, percentil 75 dos últimos 7 dias). */
const VITALS: Record<string, { label: string; good: number; poor: number; unit: "ms" | "" }> = {
  LCP: { label: "Carregamento (LCP)", good: 2500, poor: 4000, unit: "ms" },
  INP: { label: "Resposta ao toque (INP)", good: 200, poor: 500, unit: "ms" },
  CLS: { label: "Estabilidade visual (CLS)", good: 0.1, poor: 0.25, unit: "" },
  FCP: { label: "Primeiro conteúdo (FCP)", good: 1800, poor: 3000, unit: "ms" },
  TTFB: { label: "Resposta do servidor (TTFB)", good: 800, poor: 1800, unit: "ms" },
};
function Vitals() {
  const [rows, setRows] = useState<{ name: string; device: string; n: number; p75: number; good: number }[] | null>(null);
  useEffect(() => {
    fetch("/api/vitals", { cache: "no-store", signal: AbortSignal.timeout(15_000) }).then((r) => r.json()).then((j) => setRows(j.rows ?? [])).catch(() => setRows([]));
  }, []);
  const fmtV = (k: string, v: number) => (VITALS[k].unit ? (v >= 1000 ? `${(v / 1000).toFixed(1)} s` : `${Math.round(v)} ms`) : v.toFixed(2));
  return (
    <section>
      <h2 className="text-3xl text-emerald">Velocidade real</h2>
      <p className="mt-1 text-sm text-ink-soft">Medida nos aparelhos de quem visitou o site nos últimos 7 dias (75% das visitas foram iguais ou melhores).</p>
      {rows === null ? <p className="mt-4 text-sm text-ink-soft">Carregando…</p> : rows.length === 0 ? <p className="mt-4 text-sm text-ink-soft">Ainda sem medições.</p> : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead className="border-b border-line text-ink-soft"><tr><th className="py-2 pr-3 font-semibold">Métrica</th><th className="pr-3 font-semibold">Aparelho</th><th className="pr-3 text-right font-semibold">p75</th><th className="pr-3 text-right font-semibold">Boas</th><th className="text-right font-semibold">Medições</th></tr></thead>
            <tbody className="divide-y divide-line">
              {rows.filter((r) => VITALS[r.name]).map((r) => {
                const v = VITALS[r.name];
                const tone = r.p75 <= v.good ? "text-emerald" : r.p75 <= v.poor ? "text-gold-deep" : "text-danger";
                return (
                  <tr key={r.name + r.device}>
                    <td className="py-2.5 pr-3">{v.label}</td>
                    <td className="pr-3">{r.device === "mobile" ? "Celular" : "Computador"}</td>
                    <td className={`tabular pr-3 text-right font-semibold ${tone}`}>{fmtV(r.name, r.p75)}</td>
                    <td className="tabular pr-3 text-right">{r.good}%</td>
                    <td className="tabular text-right">{r.n}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
