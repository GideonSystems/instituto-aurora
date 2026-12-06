"use client";

import { useState } from "react";
import { Check, Link2, Mail } from "lucide-react";
import { actions } from "@/lib/store";
import { brl } from "@/lib/format";
import type { Enrollment } from "@/lib/types";

/** "250", "250,5" ou "1.250,00" → centavos. null se não for um valor. */
export function parseReais(raw: string): number | null {
  const t = raw.replace(/[^\d,.]/g, "").trim();
  if (!t) return null;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

/** Valor combinado com este cliente + link de cobrança (Pix ou cartão) para enviar a ele. */
export function ValorCombinado({ en }: { en: Enrollment }) {
  const [txt, setTxt] = useState(en.agreedPriceCents ? (en.agreedPriceCents / 100).toFixed(2).replace(".", ",") : "");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [mode, setMode] = useState<"avulsa" | "mensal">(en.agreedMode ?? "avulsa");
  const [sending, setSending] = useState(false);
  const [qtd, setQtd] = useState(String(en.agreedCredits ?? 1));
  const [gQtd, setGQtd] = useState("1");
  const [gWhy, setGWhy] = useState("");
  const [gBusy, setGBusy] = useState(false);
  const [gMsg, setGMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const saved = en.agreedPriceCents ?? null;
  const cents = parseReais(txt);
  const dirty = ((cents ?? null) !== saved && !(txt === "" && saved === null)) || (saved !== null && (mode !== (en.agreedMode ?? "avulsa") || Number(qtd) !== (en.agreedCredits ?? 1)));

  async function save() {
    if (txt.trim() && (cents === null || cents < 500 || cents > 2_000_000)) { setMsg({ ok: false, t: "Informe um valor entre R$ 5,00 e R$ 20.000,00." }); return; }
    const n = Math.round(Number(qtd));
    if (!Number.isFinite(n) || n < 1 || n > 30) { setMsg({ ok: false, t: "Informe de 1 a 30 consultas." }); return; }
    setBusy(true); setMsg(null);
    const r = await actions.setAgreedPrice(en.id, txt.trim() ? cents : null, mode, n);
    setBusy(false);
    setMsg(r.ok ? { ok: true, t: txt.trim() ? "Valor salvo." : "Valor removido." } : { ok: false, t: r.error ?? "Não foi possível salvar." });
  }
  async function grant() {
    const n = Math.round(Number(gQtd));
    if (!Number.isFinite(n) || n < 1 || n > 30) { setGMsg({ ok: false, t: "Informe de 1 a 30 consultas." }); return; }
    if (!window.confirm(`Liberar ${n} consulta${n > 1 ? "s" : ""} para ${en.clientName.split(" ")[0]} sem cobrança?`)) return;
    setGBusy(true); setGMsg(null);
    const r = await actions.grantCredits(en.id, n, gWhy.trim());
    setGBusy(false);
    if (r.ok) { setGMsg({ ok: true, t: `${n} consulta${n > 1 ? "s liberadas" : " liberada"}. O cliente já vê o saldo e pode agendar.` }); setGWhy(""); }
    else setGMsg({ ok: false, t: r.error ?? "Não foi possível liberar." });
  }
  async function send() {
    if (!window.confirm(`Enviar o link de pagamento por e-mail para ${en.clientEmail}?`)) return;
    setSending(true); setMsg(null);
    const r = await actions.sendPaymentLink(en.id);
    setSending(false);
    setMsg(r.ok ? { ok: true, t: `Link enviado para ${en.clientEmail}.` } : { ok: false, t: r.error ?? "Não foi possível enviar." });
  }
  async function copy() {
    const link = `${location.origin}/pagar/${en.id}`;
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2500); }
    catch { window.prompt("Copie o link de cobrança:", link); }
  }

  return (
    <section aria-labelledby={`vc-${en.id}`} className="rounded-[24px] border border-line bg-white/55 p-5 text-sm">
      <h3 id={`vc-${en.id}`} className="font-display text-[1.35rem] leading-tight text-emerald">Valor combinado</h3>
      <p className="mt-1 text-ink-soft">O valor que você combinou com {en.clientName.split(" ")[0]}. Com ele salvo, você gera o link de pagamento (Pix ou cartão) e envia ao cliente.</p>
      <fieldset className="mt-4">
        <legend className="label">Como cobrar</legend>
        <div className="mt-1 flex flex-wrap gap-2">
          {([["avulsa", "Consulta avulsa (Pix ou cartão)"], ["mensal", "Assinatura mensal (cartão)"]] as const).map(([k, l]) => (
            <label key={k} className={`cursor-pointer rounded-full border px-4 py-2 ${mode === k ? "border-emerald bg-emerald/5 font-medium" : "border-line bg-white/60"}`}>
              <input type="radio" name={`modo-${en.id}`} className="sr-only" checked={mode === k} onChange={() => { setMode(k); setMsg(null); }} />{l}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor={`vc-in-${en.id}`} className="label">Valor (R$)</label>
          <input id={`vc-in-${en.id}`} inputMode="decimal" className="field tabular w-40!" placeholder="0,00" value={txt} onChange={(e) => { setTxt(e.target.value); setMsg(null); }} />
        </div>
        <div>
          <label htmlFor={`vc-q-${en.id}`} className="label">{mode === "mensal" ? "Consultas por mês" : "Consultas neste pagamento"}</label>
          <input id={`vc-q-${en.id}`} type="number" min={1} max={30} inputMode="numeric" className="field tabular w-28!" value={qtd} onChange={(e) => { setQtd(e.target.value); setMsg(null); }} />
        </div>
        <button className="btn btn-primary btn-sm" onClick={save} disabled={busy || !dirty}>{busy ? "Salvando…" : "Salvar valor"}</button>
        {saved && !dirty && (
          <button className="btn btn-ghost btn-sm text-emerald" onClick={copy}>
            {copied ? <Check size={15} aria-hidden /> : <Link2 size={15} aria-hidden />} {copied ? "Link copiado" : "Copiar link de cobrança"}
          </button>
        )}
        {saved && !dirty && (
          <button className="btn btn-ghost btn-sm text-emerald" onClick={send} disabled={sending}>
            <Mail size={15} aria-hidden /> {sending ? "Enviando…" : "Enviar por e-mail"}
          </button>
        )}
      </div>
      <p className="mt-3 text-xs text-ink-soft" role="status">
        {msg ? <span className={msg.ok ? "text-ok" : "text-danger"}>{msg.t}</span> : saved ? <>Valor atual: <strong className="tabular">{brl(saved)}</strong>{en.agreedMode === "mensal" ? " por mês" : ""}, com {en.agreedCredits ?? 1} consulta{(en.agreedCredits ?? 1) > 1 ? "s" : ""}{en.agreedMode === "mensal" ? " por mês" : ""}.</> : "Ainda sem valor definido."}
      </p>
      <div className="mt-5 border-t border-line pt-4">
        <h4 className="font-semibold text-emerald">Liberar consultas sem pagamento</h4>
        <p className="mt-1 text-xs text-ink-soft">Cada crédito é uma consulta. O cliente vê o saldo na jornada e gasta um crédito a cada agendamento.</p>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor={`gq-${en.id}`} className="label">Consultas</label>
            <input id={`gq-${en.id}`} type="number" min={1} max={30} inputMode="numeric" className="field tabular w-24!" value={gQtd} onChange={(e) => { setGQtd(e.target.value); setGMsg(null); }} />
          </div>
          <div className="min-w-48 flex-1">
            <label htmlFor={`gw-${en.id}`} className="label">Motivo <span className="font-normal text-ink-soft">(opcional)</span></label>
            <input id={`gw-${en.id}`} className="field" value={gWhy} onChange={(e) => setGWhy(e.target.value)} placeholder="Ex.: cortesia, pacote combinado" />
          </div>
          <button className="btn btn-primary btn-sm" onClick={grant} disabled={gBusy}>{gBusy ? "Liberando…" : "Liberar"}</button>
        </div>
        {gMsg && <p className={`mt-2 text-xs ${gMsg.ok ? "text-ok" : "text-danger"}`} role="status">{gMsg.t}</p>}
      </div>
    </section>
  );
}
