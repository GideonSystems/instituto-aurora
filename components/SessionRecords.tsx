"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, Square, FileText, Sparkles, Upload, Download, Send } from "lucide-react";
import { downloadPost } from "./Anamnese";

interface Rec {
  id: string; appointmentId: string; sessionNo: number; released: boolean; ai: boolean; summaryClient: string;
  summaryTherapist?: string; hasTranscript?: boolean; hasProntuario?: boolean; sends?: { at: string; sent: string[] }[];
}
export interface ApptLite { id: string; sessionNo: number; start: string }

async function call(body: object) {
  const r = await fetch("/api/sessions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? "Não foi possível concluir.");
  return j;
}

const toB64 = (f: File) =>
  new Promise<string>((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1] ?? "");
    r.onerror = () => no(new Error("Não foi possível ler o arquivo."));
    r.readAsDataURL(f);
  });

/** Resumos liberados, para o paciente. */
export function ClientSummaries({ enrollmentId }: { enrollmentId: string }) {
  const [recs, setRecs] = useState<Rec[]>([]);
  useEffect(() => {
    call({ op: "list", enrollmentId }).then((j) => setRecs(j.records)).catch(() => {});
  }, [enrollmentId]);
  if (!recs.length) return null;
  return (
    <section aria-labelledby="res">
      <h2 id="res" className="text-3xl text-emerald">Registro dos seus encontros</h2>
      <ul className="mt-4 space-y-3">
        {recs.map((r) => (
          <li key={r.id} className="rounded-2xl border border-gold/50 bg-gold-pale/40 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-emerald">Encontro {r.sessionNo}</p>
              <button className="btn btn-ghost btn-sm text-emerald" onClick={() => downloadPost("/api/sessions", { op: "pdf", recordId: r.id }, "registro.pdf")}>
                <Download size={14} aria-hidden /> PDF
              </button>
            </div>
            <p className="mt-2 whitespace-pre-line text-sm">{r.summaryClient}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

type SR = { start(): void; stop(): void; lang: string; continuous: boolean; interimResults: boolean; onresult: ((e: any) => void) | null; onend: (() => void) | null; onerror: ((e: any) => void) | null }; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Registro do encontro (psicanalista/admin): arquivo .txt/.pdf, transcrição ao vivo ou colada → prontuário em PDF → WhatsApp. */
export function SessionRecords({ enrollmentId, appointments }: { enrollmentId: string; appointments: ApptLite[] }) {
  const [recs, setRecs] = useState<Rec[]>([]);
  const [apt, setApt] = useState(appointments[appointments.length - 1]?.id ?? "");
  const [consent, setConsent] = useState(false);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [interim, setInterim] = useState("");
  const [live, setLive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [source, setSource] = useState<"ao_vivo" | "colado">("colado");
  const sr = useRef<SR | null>(null);
  const wantLive = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);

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
    sr.current = r; wantLive.current = true; setSource("ao_vivo"); setLive(true); setFile(null); r.start();
  }
  function stopLive() { wantLive.current = false; sr.current?.stop(); setLive(false); setInterim(""); }

  async function generate() {
    setBusy(true); setMsg(file ? "Lendo o arquivo e escrevendo o prontuário… pode levar até 2 minutos." : "Escrevendo o prontuário… pode levar até 2 minutos.");
    try {
      const payload = file ? { file: { name: file.name, base64: await toB64(file) } } : { transcript: text };
      const j = await call({ op: "process", appointmentId: apt, consent, source, ...payload });
      setMsg(j.notice ?? "Prontuário gerado.");
      setText(""); setFile(null); if (fileRef.current) fileRef.current.value = "";
      load();
    } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  }
  async function save(r: Rec, patch: object) {
    try { await call({ op: "save", appointmentId: r.appointmentId, ...patch }); load(); } catch (e) { setMsg((e as Error).message); }
  }
  async function resend(r: Rec) {
    setMsg("Enviando por WhatsApp…");
    try {
      const j = await call({ op: "send", recordId: r.id });
      setMsg(j.sent?.length ? `Enviado: ${j.sent.join(", ")}.` : "Nada foi enviado: confira a conexão do WhatsApp no painel e os números.");
      load();
    } catch (e) { setMsg((e as Error).message); }
  }

  const ready = consent && !!apt && (file ? true : text.trim().length >= 40);
  return (
    <section aria-labelledby="reg">
      <h3 id="reg" className="flex items-center gap-2 text-2xl text-emerald"><FileText size={18} aria-hidden /> Prontuário do encontro</h3>
      {appointments.length === 0 ? (
        <p className="mt-3 text-sm text-ink-soft">Os registros ficam disponíveis depois que um encontro começa.</p>
      ) : (
        <div className="mt-3 space-y-4 rounded-2xl border border-line p-4">
          <label className="block text-sm">Encontro
            <select className="field mt-1" value={apt} onChange={(e) => setApt(e.target.value)}>
              {appointments.map((a) => <option key={a.id} value={a.id}>Encontro {a.sessionNo} · {a.start.replace("T", " ")}</option>)}
            </select>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>O paciente foi informado e autorizou a transcrição e o prontuário deste encontro (LGPD). O conteúdo é guardado criptografado.</span>
          </label>

          <div className="rounded-xl border border-dashed border-gold/70 bg-gold-pale/30 p-4">
            <p className="text-sm font-semibold text-emerald">1. Envie a transcrição do Meet ou do Zoom</p>
            <p className="mt-1 text-xs text-ink-soft">Arquivo .txt, .pdf, .vtt ou .srt. No Meet, abra o documento “Transcrição” no Drive e baixe em PDF ou .txt.</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <input ref={fileRef} id="tfile" type="file" accept=".txt,.pdf,.vtt,.srt,text/plain,application/pdf" className="sr-only"
                onChange={(e) => { const f = e.target.files?.[0] ?? null; setFile(f); if (f) { setText(""); setSource("colado"); } }} />
              <label htmlFor="tfile" className="btn btn-ghost btn-sm cursor-pointer text-emerald"><Upload size={14} aria-hidden /> Escolher arquivo</label>
              {file && <span className="text-sm">{file.name} <button className="text-xs text-danger underline" onClick={() => { setFile(null); if (fileRef.current) fileRef.current.value = ""; }}>remover</button></span>}
            </div>
          </div>

          {!file && (
            <>
              <p className="text-sm font-semibold text-emerald">Ou transcreva ao vivo / cole o texto</p>
              <div className="flex flex-wrap gap-2">
                {supported && (live
                  ? <button className="btn btn-sm bg-danger text-paper" onClick={stopLive}><Square size={14} aria-hidden /> Parar transcrição</button>
                  : <button className="btn btn-ghost btn-sm text-emerald" disabled={!consent} onClick={startLive}><Mic size={14} aria-hidden /> Transcrever ao vivo</button>)}
              </div>
              <textarea className="field" rows={5} aria-label="Transcrição" value={text + interim} onChange={(e) => { setText(e.target.value); if (!live) setSource("colado"); }} placeholder="A transcrição aparece aqui, ou cole o texto do Meet/Zoom." />
            </>
          )}

          <button className="btn btn-primary btn-sm" disabled={busy || !ready} onClick={generate}>
            <Sparkles size={14} aria-hidden /> {busy ? "Processando…" : "2. Gerar prontuário e enviar"}
          </button>
          <p className="text-xs text-ink-soft">Gera o prontuário completo em PDF no papel timbrado (para a equipe) e o registro do encontro (para o paciente), e envia os dois pelo WhatsApp.</p>
          {msg && <p role="status" className="text-sm text-gold-deep">{msg}</p>}
        </div>
      )}

      <ul className="mt-4 space-y-4">
        {recs.slice().reverse().map((r) => <RecCard key={r.id} r={r} onSave={save} onResend={resend} />)}
      </ul>
    </section>
  );
}

function RecCard({ r, onSave, onResend }: { r: Rec; onSave: (r: Rec, p: object) => void; onResend: (r: Rec) => void }) {
  const [t, setT] = useState(r.summaryTherapist ?? "");
  const [c, setC] = useState(r.summaryClient);
  const [open, setOpen] = useState(false);
  const last = r.sends?.[r.sends.length - 1];
  return (
    <li className="rounded-2xl bg-paper-deep/60 p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold text-emerald">Encontro {r.sessionNo} {r.ai && <span className="text-xs font-normal text-ink-soft">· escrito com IA, revise</span>}</p>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-ghost btn-sm text-emerald" onClick={() => downloadPost("/api/sessions", { op: "pdf", recordId: r.id, kind: "completo" }, "prontuario.pdf")}><Download size={14} aria-hidden /> Prontuário</button>
          <button className="btn btn-ghost btn-sm text-emerald" onClick={() => downloadPost("/api/sessions", { op: "pdf", recordId: r.id }, "registro.pdf")}><Download size={14} aria-hidden /> Via do paciente</button>
          <button className="btn btn-ghost btn-sm text-emerald" onClick={() => onResend(r)}><Send size={14} aria-hidden /> WhatsApp</button>
        </div>
      </div>
      <p className="mt-1 text-xs text-ink-soft">
        {last ? `Último envio: ${new Date(last.at).toLocaleString("pt-BR")} · ${last.sent.length ? last.sent.join(", ") : "nada enviado"}` : "Ainda não enviado."}
        {" · "}{r.released ? "visível na jornada do paciente" : "ainda não visível ao paciente"}
      </p>
      <button className="mt-2 text-xs text-emerald underline underline-offset-4" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Fechar edição" : "Editar resumos"}</button>
      {open && (
        <>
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
          </div>
        </>
      )}
    </li>
  );
}
