"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, Square, FileText, Sparkles } from "lucide-react";

interface Rec {
  id: string; appointmentId: string; sessionNo: number; released: boolean; ai: boolean; summaryClient: string;
  summaryTherapist?: string; hasTranscript?: boolean;
}
export interface ApptLite { id: string; sessionNo: number; start: string }

async function call(body: object) {
  const r = await fetch("/api/sessions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? "Não foi possível concluir.");
  return j;
}

/** Resumos liberados, para o paciente. */
export function ClientSummaries({ enrollmentId }: { enrollmentId: string }) {
  const [recs, setRecs] = useState<Rec[]>([]);
  useEffect(() => {
    call({ op: "list", enrollmentId }).then((j) => setRecs(j.records)).catch(() => {});
  }, [enrollmentId]);
  if (!recs.length) return null;
  return (
    <section aria-labelledby="res">
      <h2 id="res" className="text-3xl text-emerald">Resumo dos seus encontros</h2>
      <ul className="mt-4 space-y-3">
        {recs.map((r) => (
          <li key={r.id} className="rounded-2xl border border-gold/50 bg-gold-pale/40 p-5">
            <p className="text-sm font-semibold text-emerald">Encontro {r.sessionNo}</p>
            <p className="mt-2 whitespace-pre-line text-sm">{r.summaryClient}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

type SR = { start(): void; stop(): void; lang: string; continuous: boolean; interimResults: boolean; onresult: ((e: any) => void) | null; onend: (() => void) | null; onerror: ((e: any) => void) | null }; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Registro do encontro (psicanalista/admin): transcrição ao vivo ou colada → resumos. */
export function SessionRecords({ enrollmentId, appointments }: { enrollmentId: string; appointments: ApptLite[] }) {
  const [recs, setRecs] = useState<Rec[]>([]);
  const [apt, setApt] = useState(appointments[0]?.id ?? "");
  const [consent, setConsent] = useState(false);
  const [text, setText] = useState("");
  const [interim, setInterim] = useState("");
  const [live, setLive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [source, setSource] = useState<"ao_vivo" | "colado">("colado");
  const sr = useRef<SR | null>(null);
  const wantLive = useRef(false);

  const load = useCallback(() => {
    call({ op: "list", enrollmentId }).then((j) => setRecs(j.records)).catch(() => {});
  }, [enrollmentId]);
  useEffect(load, [load]);
  useEffect(() => () => { wantLive.current = false; sr.current?.stop(); }, []);

  const supported = typeof window !== "undefined" && ("SpeechRecognition" in window || "webkitSpeechRecognition" in window);

  function startLive() {
    const W = window as unknown as Record<string, new () => SR>;
    const R = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!R) return;
    const r = new R();
    r.lang = "pt-BR"; r.continuous = true; r.interimResults = true;
    r.onresult = (e) => {
      let fin = "", tmp = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) fin += t + "\n"; else tmp += t;
      }
      if (fin) setText((p) => p + fin);
      setInterim(tmp);
    };
    r.onend = () => { if (wantLive.current) { try { r.start(); } catch {} } else setLive(false); };
    r.onerror = (e) => { if (e.error === "not-allowed") { wantLive.current = false; setLive(false); setMsg("Permita o uso do microfone no navegador."); } };
    sr.current = r; wantLive.current = true; setSource("ao_vivo"); setLive(true); r.start();
  }
  function stopLive() { wantLive.current = false; sr.current?.stop(); setLive(false); setInterim(""); }

  async function generate() {
    setBusy(true); setMsg("");
    try {
      const j = await call({ op: "process", appointmentId: apt, transcript: text, consent, source });
      setMsg(j.notice ?? "Resumos gerados. Revise antes de liberar ao paciente.");
      setText(""); load();
    } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  }
  async function save(r: Rec, patch: object) {
    try { await call({ op: "save", appointmentId: r.appointmentId, ...patch }); load(); } catch (e) { setMsg((e as Error).message); }
  }

  return (
    <section aria-labelledby="reg">
      <h3 id="reg" className="flex items-center gap-2 text-2xl text-emerald"><FileText size={18} aria-hidden /> Registro do encontro</h3>
      {appointments.length === 0 ? (
        <p className="mt-3 text-sm text-ink-soft">Os registros ficam disponíveis depois que um encontro começa.</p>
      ) : (
        <div className="mt-3 space-y-3 rounded-2xl border border-line p-4">
          <label className="block text-sm">Encontro
            <select className="field mt-1" value={apt} onChange={(e) => setApt(e.target.value)}>
              {appointments.map((a) => <option key={a.id} value={a.id}>Encontro {a.sessionNo} · {a.start.replace("T", " ")}</option>)}
            </select>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>O paciente foi informado e autorizou a transcrição e o resumo deste encontro (LGPD). O conteúdo é guardado criptografado.</span>
          </label>
          <div className="flex flex-wrap gap-2">
            {supported && (live
              ? <button className="btn btn-sm bg-danger text-paper" onClick={stopLive}><Square size={14} aria-hidden /> Parar transcrição</button>
              : <button className="btn btn-primary btn-sm" disabled={!consent} onClick={startLive}><Mic size={14} aria-hidden /> Transcrever ao vivo</button>)}
          </div>
          <p className="text-xs text-ink-soft">
            Ao vivo: usa o microfone deste computador (use alto-falante ou deixe o encontro no Meet/Zoom em outra aba para captar os dois lados).
            Ou ative a transcrição do próprio Meet/Zoom e cole o texto abaixo ao final.
          </p>
          <label className="block text-sm">Transcrição
            <textarea className="field mt-1" rows={7} value={text + interim} onChange={(e) => { setText(e.target.value); if (!live) setSource("colado"); }} placeholder="A transcrição aparece aqui, ou cole o texto do Meet/Zoom." />
          </label>
          <button className="btn btn-primary btn-sm" disabled={busy || !consent || text.trim().length < 40 || !apt} onClick={generate}>
            <Sparkles size={14} aria-hidden /> {busy ? "Gerando…" : "Gerar resumos"}
          </button>
          {msg && <p role="status" className="text-sm text-gold-deep">{msg}</p>}
        </div>
      )}

      <ul className="mt-4 space-y-4">
        {recs.map((r) => <RecCard key={r.id} r={r} onSave={save} />)}
      </ul>
    </section>
  );
}

function RecCard({ r, onSave }: { r: Rec; onSave: (r: Rec, p: object) => void }) {
  const [t, setT] = useState(r.summaryTherapist ?? "");
  const [c, setC] = useState(r.summaryClient);
  return (
    <li className="rounded-2xl bg-paper-deep/60 p-4 text-sm">
      <p className="font-semibold text-emerald">Encontro {r.sessionNo} {r.ai && <span className="text-xs font-normal text-ink-soft">· resumo por IA, revise</span>}</p>
      <label className="mt-3 block text-xs text-ink-soft">Resumo para você (privado)
        <textarea className="field mt-1" rows={6} value={t} onChange={(e) => setT(e.target.value)} />
      </label>
      <label className="mt-3 block text-xs text-ink-soft">Resumo para o paciente
        <textarea className="field mt-1" rows={5} value={c} onChange={(e) => setC(e.target.value)} />
      </label>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button className="btn btn-ghost btn-sm text-emerald" onClick={() => onSave(r, { summaryTherapist: t, summaryClient: c })}>Salvar edição</button>
        <button className="btn btn-primary btn-sm" onClick={() => onSave(r, { summaryTherapist: t, summaryClient: c, released: !r.released })}>
          {r.released ? "Recolher do paciente" : "Liberar ao paciente"}
        </button>
        <span className="text-xs text-ink-soft">{r.released ? "Visível para o paciente" : "Ainda não visível ao paciente"}</span>
      </div>
    </li>
  );
}
