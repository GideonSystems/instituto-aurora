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
import type { Approval, Program, Settings, Therapist } from "@/lib/types";
import { readMeet, writeMeet } from "@/lib/catalog";

const TABS = ["Visão geral", "Aprovações", "Matrículas", "Pagamentos", "Programas", "Equipe e agenda", "Configurações", "Registros"] as const;
type Tab = (typeof TABS)[number];

export function Admin() {
  const db = useDB();
  const ready = useReady();
  const [tab, setTab] = useState<Tab>("Visão geral");
  const pending = db.approvals.filter((a) => a.status === "pendente").length;

  if (!ready) return <div className="px-5 py-24 text-center text-ink-soft">Carregando…</div>;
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

function Enrollments() {
  const db = useDB();
  const actor = db.session?.name ?? "admin";
  const [open, setOpen] = useState<string | null>(null);
  const [delta, setDelta] = useState(1);
  const [reason, setReason] = useState("");
  return (
    <div>
      <div className="mb-4 flex justify-end">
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
        {db.enrollments.map((e) => (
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
    </div>
  );
}

function Payments() {
  const db = useDB();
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
          {db.payments.map((p) => (
            <tr key={p.id}>
              <td className="py-3 pr-3">{db.enrollments.find((e) => e.id === p.enrollmentId)?.clientName}<span className="block text-xs text-ink-soft">{p.externalId}</span></td>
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
    priceCents: 100000,
    maxInstallments: 12,
    sessionMinutes: 50,
    active: false,
    order,
    icon: "sprout",
    sessions: Array.from({ length: 8 }, (_, i) => ({ no: i + 1, theme: "", goal: "", task: "", material: "" })),
  };
}

function Programs() {
  const db = useDB();
  const [editing, setEditing] = useState<Program | null>(null);
  if (editing) return <ProgramEditor key={editing.id} initial={editing} onClose={() => setEditing(null)} />;
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-soft">Nomes, preços e os 8 encontros são editáveis aqui, sem mexer em código.</p>
        <button className="btn btn-primary btn-sm" onClick={() => setEditing(blankProgram(db.programs.length + 1, db.tracks[0].id))}>
          <Plus size={16} aria-hidden /> Novo programa
        </button>
      </div>
      <ul className="divide-y divide-line border-y border-line">
        {db.programs.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div>
              <p className="font-display text-2xl text-emerald">{p.name}</p>
              <p className="text-sm text-ink-soft">
                {db.tracks.find((t) => t.id === p.trackId)?.name} · {brl(p.priceCents)} · {p.active ? "ativo" : "oculto"}
                {p.draft && <span className="ml-2 rounded-full bg-gold-pale px-2 py-0.5 text-xs text-gold-deep">texto provisório</span>}
              </p>
            </div>
            <button className="btn btn-ghost btn-sm text-emerald" onClick={() => setEditing(structuredClone(p))}>Editar</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ProgramEditor({ initial, onClose }: { initial: Program; onClose: () => void }) {
  const db = useDB();
  const [p, setP] = useState<Program>(initial);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const isExisting = db.programs.some((x) => x.id === initial.id);
  const set = <K extends keyof Program>(k: K, v: Program[K]) => setP((x) => ({ ...x, [k]: v }));
  const T = (label: string, k: "name" | "slug" | "tagline" | "promise", textarea = false, ro = false) => (
    <div>
      <label className="label" htmlFor={`f-${k}`}>{label}</label>
      {textarea ? <textarea id={`f-${k}`} rows={2} className="field" value={p[k]} onChange={(e) => set(k, e.target.value)} /> : <input id={`f-${k}`} className="field" readOnly={ro} value={p[k]} onChange={(e) => set(k, e.target.value)} />}
    </div>
  );
  return (
    <form
      className="space-y-6"
      onSubmit={async (e) => {
        e.preventDefault();
        const slug = p.slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-");
        if (!slug || !p.name.trim()) return setErr("Informe o nome e o endereço do programa.");
        setBusy(true);
        const r = await actions.saveProgram({ ...p, id: isExisting ? p.id : slug, draft: false, slug, objectives: p.objectives.filter(Boolean) });
        setBusy(false);
        if (!r.ok) return setErr(`Não foi possível salvar: ${r.error}`);
        onClose();
      }}
    >
      <h2 className="text-3xl text-emerald">{initial.name}</h2>
      <div className="grid gap-4 md:grid-cols-2">
        {T("Nome comercial", "name")}
        {T("Endereço (slug)", "slug", false, isExisting)}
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
      <div className="grid gap-4 sm:grid-cols-3 md:grid-cols-6">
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
          <input id="f-pr" type="number" min={0} step="0.01" className="field tabular" value={p.priceCents / 100} onChange={(e) => set("priceCents", Math.round(Number(e.target.value) * 100))} />
        </div>
        <div>
          <label className="label" htmlFor="f-ip">Parcelas</label>
          <input id="f-ip" type="number" min={1} max={12} className="field tabular" value={p.maxInstallments} onChange={(e) => set("maxInstallments", Number(e.target.value))} />
        </div>
        <div>
          <label className="label" htmlFor="f-dm">Minutos</label>
          <input id="f-dm" type="number" min={30} className="field tabular" value={p.sessionMinutes} onChange={(e) => set("sessionMinutes", Number(e.target.value))} />
        </div>
      </div>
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
        <legend className="mb-3 font-display text-2xl text-emerald">Os 8 encontros</legend>
        <div className="space-y-4">
          {p.sessions.map((s, i) => (
            <div key={s.no} className="grid gap-3 rounded-2xl border border-line p-4 md:grid-cols-[2.5rem_1fr_1fr]">
              <span className="font-display text-3xl text-gold-deep">{s.no}</span>
              <div className="space-y-2">
                <input aria-label={`Tema do encontro ${s.no}`} className="field" placeholder="Tema" value={s.theme} onChange={(e) => set("sessions", p.sessions.map((x, j) => (j === i ? { ...x, theme: e.target.value } : x)))} />
                <input aria-label={`Objetivo do encontro ${s.no}`} className="field" placeholder="Objetivo" value={s.goal} onChange={(e) => set("sessions", p.sessions.map((x, j) => (j === i ? { ...x, goal: e.target.value } : x)))} />
              </div>
              <div className="space-y-2">
                <input aria-label={`Tarefa do encontro ${s.no}`} className="field" placeholder="Tarefa entre encontros" value={s.task} onChange={(e) => set("sessions", p.sessions.map((x, j) => (j === i ? { ...x, task: e.target.value } : x)))} />
                <input aria-label={`Material do encontro ${s.no}`} className="field" placeholder="Material" value={s.material} onChange={(e) => set("sessions", p.sessions.map((x, j) => (j === i ? { ...x, material: e.target.value } : x)))} />
              </div>
            </div>
          ))}
        </div>
      </fieldset>
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      <div className="flex gap-3">
        <button className="btn btn-primary" disabled={busy}>{busy ? "Salvando…" : "Salvar programa"}</button>
        <button type="button" className="btn btn-ghost text-ink-soft" onClick={onClose}>Cancelar</button>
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
  return (
    <div className="space-y-10">
      <section>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-3xl text-emerald">{db.session?.real ? "E-mails registrados" : "E-mails enviados (simulação)"}</h2>
          {!db.session?.real && <button className="btn btn-ghost btn-sm text-ink-soft" onClick={() => confirm("Voltar tudo para os dados de demonstração? Isso apaga o que foi criado neste navegador.") && actions.resetDemo()}>
            <RotateCcw size={16} aria-hidden /> Restaurar demonstração
          </button>}
        </div>
        <ul className="mt-4 divide-y divide-line border-y border-line text-sm">
          {db.outbox.length === 0 && <li className="py-4 text-ink-soft">Nenhum e-mail ainda.</li>}
          {db.outbox.slice(0, 12).map((m) => (
            <li key={m.id} className="py-3">
              <p className="font-semibold">{m.subject}</p>
              <p className="text-ink-soft">Para {m.to}</p>
              <p className="mt-1 break-words">{m.body}</p>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="text-3xl text-emerald">Registro de ações</h2>
        <ul className="mt-4 divide-y divide-line border-y border-line text-sm">
          {db.audit.length === 0 && <li className="py-4 text-ink-soft">Nenhuma ação registrada.</li>}
          {db.audit.slice(0, 30).map((a) => (
            <li key={a.id} className="flex flex-wrap justify-between gap-2 py-2.5">
              <span><strong>{a.action}</strong> · {a.detail}</span>
              <span className="text-ink-soft">{a.actor} · {new Date(a.at).toLocaleString("pt-BR")}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

