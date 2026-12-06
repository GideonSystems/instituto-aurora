"use client";

import { useState } from "react";
import { Check, Link2, X } from "lucide-react";
import { useDB } from "@/lib/store";
import { parseReais } from "./ValorCombinado";

/** Gera o link de matrícula: a psicanalista define o valor; o cliente abre o link, preenche a ficha e paga. */
export function LinkMatricula({ onClose }: { onClose: () => void }) {
  const db = useDB();
  const mine = db.session?.therapistId;
  const [therapistId, setTherapistId] = useState(mine ?? db.therapists[0]?.id ?? "");
  const [valor, setValor] = useState("");
  const [mode, setMode] = useState<"avulsa" | "mensal">("avulsa");
  const [qtd, setQtd] = useState("1");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);

  async function gerar() {
    const cents = parseReais(valor);
    if (cents === null || cents < 500 || cents > 2_000_000) { setErr("Informe um valor entre R$ 5,00 e R$ 20.000,00."); return; }
    const n = Number(qtd);
    if (!Number.isInteger(n) || n < 1 || n > 30) { setErr("Informe de 1 a 30 consultas."); return; }
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/cobranca", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "convite", therapistId, cents, mode, credits: n }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "Não foi possível criar o link.");
      setLink(`${window.location.origin}/matricula/${d.id}`);
    } catch (e) { setErr(e instanceof Error ? e.message : "Não foi possível criar o link."); }
    setBusy(false);
  }
  async function copiar() {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* o link está visível para copiar à mão */ }
  }

  return (
    <div className="rounded-[20px] border border-line bg-white/70 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-2xl text-emerald">Link de matrícula</h3>
          <p className="mt-1 max-w-xl text-sm text-ink-soft">Escolha o valor combinado. O cliente abre o link, preenche a ficha de matrícula e paga. O link vale por 14 dias e serve para uma pessoa.</p>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Fechar"><X size={16} aria-hidden /></button>
      </div>
      {link ? (
        <div className="mt-4 space-y-3">
          <input readOnly className="field" value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Link de matrícula" />
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary btn-sm" onClick={copiar}>{copied ? <><Check size={15} aria-hidden /> Copiado</> : <><Link2 size={15} aria-hidden /> Copiar link</>}</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setLink(""); setValor(""); }}>Gerar outro</button>
          </div>
        </div>
      ) : (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="lm-th" className="label">Psicanalista</label>
            <select id="lm-th" className="field" value={therapistId} onChange={(e) => setTherapistId(e.target.value)}>
              {db.therapists.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="lm-valor" className="label">Valor (R$)</label>
            <input id="lm-valor" inputMode="decimal" className="field" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="250,00" />
          </div>
          <fieldset>
            <legend className="label">Como cobrar</legend>
            <label className="mr-5 inline-flex items-center gap-2 text-sm"><input type="radio" name="lm-mode" className="accent-emerald" checked={mode === "avulsa"} onChange={() => setMode("avulsa")} /> Avulsa (Pix ou cartão)</label>
            <label className="inline-flex items-center gap-2 text-sm"><input type="radio" name="lm-mode" className="accent-emerald" checked={mode === "mensal"} onChange={() => setMode("mensal")} /> Assinatura mensal (cartão)</label>
          </fieldset>
          <div>
            <label htmlFor="lm-qtd" className="label">{mode === "mensal" ? "Consultas por mês" : "Consultas neste pagamento"}</label>
            <input id="lm-qtd" type="number" min={1} max={30} className="field w-28!" value={qtd} onChange={(e) => setQtd(e.target.value)} />
          </div>
          {err && <p role="alert" className="text-sm text-danger sm:col-span-2">{err}</p>}
          <div className="sm:col-span-2">
            <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={gerar}>{busy ? "Gerando…" : "Gerar link"}</button>
          </div>
        </div>
      )}
    </div>
  );
}
