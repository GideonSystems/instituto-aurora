"use client";

import { useEffect, useState } from "react";
import { ClipboardList, Download, CheckCircle2 } from "lucide-react";
import { PERSONAL, QUESTIONS, REQUIRED, type AnamneseData, type AnamneseField } from "@/lib/anamnese";

async function call(body: object) {
  const r = await fetch("/api/anamnese", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? "Não foi possível concluir.");
  return j;
}

export async function downloadPost(url: string, body: object, fallbackName: string) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "Não foi possível gerar o PDF.");
  const name = /filename="([^"]+)"/.exec(r.headers.get("content-disposition") ?? "")?.[1] ?? fallbackName;
  const blob = await r.blob();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

function Field({ f, value, onChange }: { f: AnamneseField; value: string; onChange: (v: string) => void }) {
  const id = `an-${f.id}`;
  const req = REQUIRED.includes(f.id);
  if (f.kind === "choice") {
    return (
      <fieldset>
        <legend className="label">{f.label}</legend>
        <div className="flex flex-wrap gap-2">
          {f.options!.map((o) => (
            <label key={o} className={`btn btn-sm cursor-pointer ${value === o ? "btn-primary" : "btn-ghost text-emerald"}`}>
              <input type="radio" name={id} className="sr-only" checked={value === o} onChange={() => onChange(o)} /> {o}
            </label>
          ))}
        </div>
      </fieldset>
    );
  }
  return (
    <div className={f.half ? "" : "sm:col-span-2"}>
      <label htmlFor={id} className="label">{f.label}{req && <span className="text-danger" aria-hidden> *</span>}</label>
      {f.kind === "long" ? (
        <textarea id={id} rows={3} className="field" value={value} onChange={(e) => onChange(e.target.value)} required={req} />
      ) : (
        <input id={id} type={f.kind === "date" ? "date" : "text"} className="field" value={value} onChange={(e) => onChange(e.target.value)} required={req} />
      )}
    </div>
  );
}

/**
 * Ficha de anamnese. mode="paciente": aparece na jornada como pendência até ser enviada.
 * mode="equipe": leitura e correção pela psicanalista/admin, com PDF timbrado.
 */
export function Anamnese({ enrollmentId, mode }: { enrollmentId: string; mode: "paciente" | "equipe" }) {
  const [data, setData] = useState<AnamneseData>({});
  const [saved, setSaved] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    call({ op: "get", enrollmentId })
      .then((j) => { setData(j.data ?? j.prefill ?? {}); setSaved(j.updatedAt); setLoaded(true); })
      .catch(() => setLoaded(true));
  }, [enrollmentId]);

  if (!loaded) return null;
  const set = (k: string, v: string) => setData((d) => ({ ...d, [k]: v }));
  const answered = QUESTIONS.filter((q) => data[q.id]?.trim()).length;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg("");
    try {
      await call({ op: "save", enrollmentId, data });
      setSaved(new Date().toISOString());
      setMsg(mode === "paciente" ? "Ficha enviada. Obrigado! Sua psicanalista vai ler antes do primeiro encontro." : "Ficha salva.");
      if (mode === "paciente") setOpen(false);
    } catch (err) { setMsg((err as Error).message); }
    setBusy(false);
  }

  const pending = mode === "paciente" && !saved;
  return (
    <section aria-labelledby="anam" className={`rounded-[28px] border p-6 ${pending ? "border-gold/70 bg-gold-pale/50" : "border-line"}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="anam" className="flex items-center gap-2 text-3xl text-emerald">
            {saved ? <CheckCircle2 size={22} className="text-ok" aria-hidden /> : <ClipboardList size={22} aria-hidden />} Ficha de anamnese
          </h2>
          <p className="mt-1 text-sm text-ink-soft">
            {mode === "paciente"
              ? saved ? "Recebida. Você pode revisar suas respostas quando quiser." : "Antes do primeiro encontro, conte um pouco da sua história. Leva uns 15 minutos e só a sua psicanalista lê."
              : saved ? `Preenchida · ${answered} de ${QUESTIONS.length} perguntas respondidas · atualizada em ${new Date(saved).toLocaleDateString("pt-BR")}` : "O paciente ainda não preencheu. Você pode preencher durante o primeiro encontro."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {mode === "equipe" && saved && (
            <button className="btn btn-ghost btn-sm text-emerald" onClick={() => downloadPost("/api/anamnese", { op: "pdf", enrollmentId }, "anamnese.pdf").catch((e) => setMsg(e.message))}>
              <Download size={14} aria-hidden /> PDF
            </button>
          )}
          <button className={`btn btn-sm ${pending ? "btn-primary" : "btn-ghost text-emerald"}`} aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? "Fechar" : saved ? (mode === "equipe" ? "Ver ficha" : "Revisar") : "Preencher ficha"}
          </button>
        </div>
      </div>

      {open && (
        <form onSubmit={save} className="mt-6 space-y-8">
          <div>
            <h3 className="font-display text-2xl text-emerald">Dados pessoais</h3>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              {PERSONAL.map((f) => <Field key={f.id} f={f} value={data[f.id] ?? ""} onChange={(v) => set(f.id, v)} />)}
            </div>
          </div>
          <div>
            <h3 className="font-display text-2xl text-emerald">Questões para avaliação</h3>
            <p className="text-sm text-ink-soft">Responda com suas palavras. Pode deixar em branco o que não quiser contar agora.</p>
            <div className="mt-4 grid gap-5">
              {QUESTIONS.map((f) => <Field key={f.id} f={f} value={data[f.id] ?? ""} onChange={(v) => set(f.id, v)} />)}
            </div>
          </div>
          <p className="text-xs text-ink-soft">Suas respostas são dados de saúde: ficam criptografadas e só a equipe que acompanha você tem acesso (LGPD).</p>
          <button className="btn btn-primary" disabled={busy}>{busy ? "Enviando…" : saved ? "Salvar alterações" : "Enviar ficha"}</button>
        </form>
      )}
      {msg && <p role="status" className="mt-3 text-sm text-gold-deep">{msg}</p>}
    </section>
  );
}
