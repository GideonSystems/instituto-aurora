"use client";

import { useEffect, useState } from "react";
import { Download, MessageCircle, Plus, RotateCcw } from "lucide-react";
import { downloadPost } from "./Anamnese";
import { Gate } from "./Gate";
import { deriveItems } from "@/lib/notifications";
import { iconKeys } from "./ProgramIcon";
import { actions, apptsOf, creditsOf, useDB, useReady } from "@/lib/store";
import { brl, uid } from "@/lib/format";
import { fmtShort, parseLocal } from "@/lib/agenda";
import type { Approval, Program, Settings, Therapist, Track } from "@/lib/types";
import { readMeet, writeMeet } from "@/lib/catalog";
import { PanelSkeleton } from "./Skeleton";

const TABS = ["Visão geral", "Aprovações", "Matrículas", "Pagamentos", "Programas", "Equipe e agenda", "Configurações", "Registros"] as const;
type Tab = (typeof TABS)[number];

export function Admin() {
  const db = useDB();
  const ready = useReady();
  const [tab, setTab] = useState<Tab>("Visão geral");
  const pending = db.approvals.filter((a) => a.status === "pendente").length;

  if (!ready) return <PanelSkeleton />;
  if (db.session?.role !== "admin")
    return <Gate title="Área da administração" text="Entre com a conta de administração para continuar." cta="Entrar" href="/entrar" />;

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 md:py-12">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-[2.6rem] text-emerald md:text-5xl">Painel</h1>
        <a href="/terapeuta" className="btn btn-ghost btn-sm text-emerald">Atendimentos e prontuários</a>
      </div>
      <div role="tablist" aria-label="Seções do painel" className="strip -mx-5 mt-6 flex gap-1 overflow-x-auto border-b border-line px-5">
        {TABS.map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`relative min-h-12 shrink-0 px-4 text-sm font-semibold transition-colors ${tab === t ? "text-emerald" : "text-ink-soft hover:text-emerald"}`}
          >
            {t}
            {t === "Aprovações" && pending > 0 && (
              <span className="ml-2 rounded-full bg-gold px-2 py-0.5 text-xs text-emerald">{pending}</span>
            )}
            {tab === t && <span className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-emerald" />}
          </button>
        ))}
      </div>
      <div className="mt-8" role="tabpanel">
        {tab === "Visão geral" && <Overview />}
        {tab === "Aprovações" && <Approvals />}
        {tab === "Matrículas" && <Enrollments />}
        {tab === "Pagamentos" && <Payments />}
        {tab === "Programas" && <Programs />}
        {tab === "Equipe e agenda" && <Team />}
        {tab === "Configurações" && <SettingsForm />}
        {tab === "Registros" && <Logs />}
      </div>
    </div>
  );
}

const Stat = ({ v, l }: { v: string; l: string }) => (
  <div className="rounded-2xl border border-line bg-paper-deep/50 p-5">
    <p className="tabular font-display text-[2rem] leading-none text-emerald md:text-[2.2rem]">{v}</p>
    <p className="mt-2 text-sm text-ink-soft">{l}</p>
  </div>
);

function Overview() {
  const db = useDB();
  const [now] = useState(() => new Date());
  const paid = db.payments.filter((p) => p.status === "aprovado");
  const revenue = paid.reduce((s, p) => s + p.amountCents - p.feeCents, 0);
  const active = db.enrollments.filter((e) => e.status === "ativa");
  const weekEnd = new Date(now.getTime() + 7 * 864e5);
  const week = db.appointments.filter((a) => ["confirmado", "aguardando_aprovacao"].includes(a.status) && parseLocal(a.start) >= now && parseLocal(a.start) <= weekEnd);
  const openCredits = active.reduce((s, e) => s + Math.max(0, creditsOf(db, e)), 0);
  const completion = active.length
    ? Math.round(
        (active.reduce((s, e) => s + apptsOf(db, e.id).filter((a) => a.status === "realizado").length / e.creditsTotal, 0) / active.length) * 100,
      )
    : 0;
  const byProgram = db.programs.map((p) => ({
    name: p.name,
    total: paid.filter((x) => db.enrollments.find((e) => e.id === x.enrollmentId)?.programId === p.id).reduce((s, x) => s + x.amountCents - x.feeCents, 0),
    n: paid.filter((x) => db.enrollments.find((e) => e.id === x.enrollmentId)?.programId === p.id).length,
  }));
  const max = Math.max(1, ...byProgram.map((x) => x.total));

  const todo = deriveItems(db, now).filter((i) => i.kind === "pendencia");
  return (
    <div className="space-y-10">
      {todo.length > 0 && (
        <section aria-labelledby="todo" className="rounded-[28px] border border-gold/60 bg-gold-pale/40 p-6">
          <h2 id="todo" className="text-3xl text-emerald">Pendências ({todo.length})</h2>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {todo.slice(0, 8).map((i) => (
              <li key={i.id} className={`rounded-xl border p-3 text-sm ${i.tone === "alerta" ? "border-danger/50 bg-[#fbeeee]" : "border-gold/40 bg-paper"}`}>
                <p className="font-semibold text-emerald">{i.title}</p>
                <p className="text-ink-soft">{i.text}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat v={brl(revenue)} l="Receita líquida aprovada" />
        <Stat v={String(active.length)} l="Matrículas ativas" />
        <Stat v={String(week.length)} l="Encontros nos próximos 7 dias" />
        <Stat v={String(openCredits)} l="Créditos em aberto" />
        <Stat v={`${completion}%`} l="Conclusão média da jornada" />
      </div>
      <section>
        <h2 className="text-3xl text-emerald">Vendas por programa</h2>
        <ul className="mt-5 space-y-3">
          {byProgram.map((x) => (
            <li key={x.name} className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-4 text-sm">
              <span className="truncate font-medium">{x.name}</span>
              <span className="h-3 overflow-hidden rounded-full bg-paper-deep">
                <span className="block h-full rounded-full bg-emerald" style={{ width: `${(x.total / max) * 100}%` }} />
              </span>
              <span className="tabular text-right text-ink-soft">{x.n} · {brl(x.total)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

const kindLabel: Record<Approval["kind"], string> = {
  horario_noturno: "Horário a partir das 19h",
  pix_direto: "Pix direto na chave",
  remarcacao_fora_prazo: "Remarcação fora do prazo",
};

function Approvals() {
  const db = useDB();
  const actor = db.session?.name ?? "admin";
  const list = db.approvals.filter((a) => a.status === "pendente");
  const history = db.approvals.filter((a) => a.status !== "pendente").slice(0, 8);
  const detail = (a: Approval) => {
    if (a.kind === "pix_direto") {
      const p = db.payments.find((x) => x.id === a.refId);
      return p ? `Recebimento de ${brl(p.amountCents)} na chave Pix` : "";
    }
    const ap = db.appointments.find((x) => x.id === a.refId);
    if (!ap) return "";
    return a.kind === "remarcacao_fora_prazo" && a.payload ? `Encontro ${ap.sessionNo}: ${fmtShort(ap.start)} → ${fmtShort(a.payload)}` : `Encontro ${ap.sessionNo}: ${fmtShort(ap.start)}`;
  };
  return (
    <div className="space-y-8">
      {list.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line p-8 text-center text-ink-soft">Nada aguardando aprovação.</p>
      ) : (
        <ul className="space-y-3">
          {list.map((a) => {
            const en = db.enrollments.find((e) => e.id === a.enrollmentId);
            return (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line p-5">
                <div>
                  <p className="font-semibold">{kindLabel[a.kind]}</p>
                  <p className="text-sm text-ink-soft">{en?.clientName} · {detail(a)}</p>
                </div>
                <div className="flex gap-2">
                  <button className="btn btn-primary btn-sm" onClick={() => actions.resolveApproval(a.id, true, actor)}>Aprovar</button>
                  <button className="btn btn-ghost btn-sm text-danger" onClick={() => actions.resolveApproval(a.id, false, actor)}>Recusar</button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {history.length > 0 && (
        <section>
          <h2 className="text-2xl text-emerald">Decididas recentemente</h2>
          <ul className="mt-3 divide-y divide-line border-y border-line text-sm">
            {history.map((a) => (
              <li key={a.id} className="flex justify-between py-2.5">
                <span>{kindLabel[a.kind]} · {db.enrollments.find((e) => e.id === a.enrollmentId)?.clientName}</span>
                <span className={a.status === "aprovado" ? "text-ok" : "text-danger"}>{a.status}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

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

function Enrollments() {
  const db = useDB();
  const actor = db.session?.name ?? "admin";
  const [open, setOpen] = useState<string | null>(null);
  const [delta, setDelta] = useState(1);
  const [reason, setReason] = useState("");
  const page = usePaged(db.enrollments);
  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="text-sm text-ink-soft">{db.enrollments.length} matrícula{db.enrollments.length === 1 ? "" : "s"}</p>
        <button
          className="btn btn-ghost btn-sm text-emerald"
          onClick={() =>
            exportCsv(
              [["Cliente", "E-mail", "Programa", "Psicanalista", "Status", "Créditos disponíveis", "Criada em"], ...db.enrollments.map((e) => [e.clientName, e.clientEmail, db.programs.find((p) => p.id === e.programId)?.name ?? "", db.therapists.find((t) => t.id === e.therapistId)?.name ?? "", e.status, String(creditsOf(db, e)), e.createdAt.slice(0, 10)])],
              "matriculas-aurora.csv",
            )
          }
        >
          <Download size={16} aria-hidden /> Exportar CSV
        </button>
      </div>
      <ul className="divide-y divide-line border-y border-line">
        {page.items.map((e) => (
          <li key={e.id} className="py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-semibold">{e.clientName}{e.partner && <span className="font-normal text-ink-soft"> + {e.partner.name}</span>}</p>
                <p className="text-sm text-ink-soft">
                  {db.programs.find((p) => p.id === e.programId)?.name} · {db.therapists.find((t) => t.id === e.therapistId)?.short} · {e.status.replace("_", " ")}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="tabular text-sm"><strong>{creditsOf(db, e)}</strong> créditos</span>
                {db.session?.real && (
                  <button className="btn btn-ghost btn-sm text-emerald" title="Ficha de anamnese em PDF" onClick={() => downloadPost("/api/anamnese", { op: "pdf", enrollmentId: e.id }, "anamnese.pdf").catch((x) => window.alert(x.message))}>
                    <Download size={14} aria-hidden /> Anamnese
                  </button>
                )}
                <button className="btn btn-ghost btn-sm text-emerald" onClick={() => setOpen(open === e.id ? null : e.id)}>Ajustar</button>
              </div>
            </div>
            {open === e.id && (
              <form
                className="mt-3 flex flex-wrap items-end gap-3 rounded-xl bg-paper-deep/60 p-4"
                onSubmit={async (ev) => {
                  ev.preventDefault();
                  if (!reason.trim()) return;
                  const r = await actions.adjustCredits(e.id, delta, reason.trim(), actor);
                  if (!r.ok) return window.alert(r.error ?? "Não foi possível ajustar.");
                  setReason("");
                  setOpen(null);
                }}
              >
                <div>
                  <label className="label" htmlFor={`d-${e.id}`}>Créditos (+/−)</label>
                  <input id={`d-${e.id}`} type="number" className="field tabular w-28" value={delta} onChange={(x) => setDelta(Number(x.target.value))} />
                </div>
                <div className="min-w-56 flex-1">
                  <label className="label" htmlFor={`r-${e.id}`}>Motivo (fica no registro)</label>
                  <input id={`r-${e.id}`} className="field" value={reason} onChange={(x) => setReason(x.target.value)} />
                </div>
                <button className="btn btn-primary btn-sm" disabled={!reason.trim() || delta === 0}>Salvar ajuste</button>
              </form>
            )}
          </li>
        ))}
      </ul>
      {page.button}
    </div>
  );
}

function Payments() {
  const db = useDB();
  const page = usePaged(db.payments);
  const nameOf = new Map(db.enrollments.map((e) => [e.id, e.clientName]));
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="border-b border-line text-ink-soft">
          <tr>
            <th className="py-2 pr-3 font-semibold">Cliente</th>
            <th className="pr-3 font-semibold">Método</th>
            <th className="pr-3 text-right font-semibold">Valor</th>
            <th className="pr-3 font-semibold">Status</th>
            <th className="font-semibold">Ações</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {page.items.map((p) => (
            <tr key={p.id}>
              <td className="py-3 pr-3">{nameOf.get(p.enrollmentId)}<span className="block text-xs text-ink-soft">{p.externalId}</span></td>
              <td className="pr-3">{p.method.replace("_", " ")}{p.installments > 1 && ` ${p.installments}x`}</td>
              <td className="tabular pr-3 text-right">{brl(p.amountCents)}</td>
              <td className="pr-3">{p.status.replace("_", " ")}</td>
              <td>
                {p.status === "aprovado" && <button className="btn btn-ghost btn-sm text-danger" onClick={async () => { if (!confirm("Estornar este pagamento no gateway? A matrícula será cancelada e o valor devolvido ao cliente.")) return; const r = await actions.refundPayment(p.id); if (!r.ok) window.alert(r.error ?? "Não foi possível estornar."); }}>Estornar</button>}
                {p.status === "pendente" && !db.session?.real && <button className="btn btn-ghost btn-sm text-emerald" onClick={() => actions.renewPix(p.id)}>Reenviar cobrança</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {page.button}
    </div>
  );
}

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
      <div className="sticky bottom-0 -mx-5 flex gap-3 border-t border-line bg-paper/95 px-5 py-4 backdrop-blur">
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
