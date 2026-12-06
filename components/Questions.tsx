"use client";

import { useEffect, useRef, useState } from "react";
import { MessageCircleQuestion, Send } from "lucide-react";
import { actions, useDB } from "@/lib/store";

const fmt = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

/**
 * Canal de dúvidas: conversa privada entre uma pessoa (cliente ou parceiro) e a psicanalista da matrícula.
 * `memberEmail` = de quem é a conversa. `as` = quem está escrevendo.
 */
export function Questions({ enrollmentId, memberEmail, as, therapistName }: { enrollmentId: string; memberEmail: string; as: "cliente" | "terapeuta"; therapistName?: string }) {
  const db = useDB();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [risk, setRisk] = useState(false);
  const endRef = useRef<HTMLLIElement>(null);
  const thread = db.messages
    .filter((m) => m.enrollmentId === enrollmentId && m.memberEmail.toLowerCase() === memberEmail.toLowerCase())
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [thread.length]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    setErr("");
    setText(""); // a mensagem já aparece na conversa enquanto vai para o servidor
    const r = await actions.sendMessage(enrollmentId, body, as === "terapeuta" ? memberEmail : undefined);
    setBusy(false);
    if (!r.ok) {
      setText(body); // devolve o texto para tentar de novo
      return setErr(r.error ?? "Não foi possível enviar.");
    }
    setRisk(!!r.risk);
  }

  return (
    <section aria-labelledby={`q-${enrollmentId}`} className="rounded-[28px] border border-line p-6">
      <h2 id={`q-${enrollmentId}`} className="flex items-center gap-2 text-3xl text-emerald">
        <MessageCircleQuestion size={24} className="text-gold-deep" aria-hidden /> {as === "cliente" ? "Tire suas dúvidas" : "Conversa"}
      </h2>
      <p className="mt-1 text-sm text-ink-soft">
        {as === "cliente"
          ? `Escreva para ${therapistName ?? "a sua psicanalista"}. Só vocês dois leem, e a resposta chega por aqui. Não é um canal de emergência.`
          : "Conversa privada com esta pessoa."}
      </p>

      <ul className="mt-5 max-h-80 space-y-3 overflow-y-auto pr-1" aria-live="polite">
        {thread.length === 0 && <li className="text-sm text-ink-soft">Nenhuma mensagem ainda.</li>}
        {thread.map((m) => {
          const mine = m.authorRole === as;
          return (
            <li key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${mine ? "bg-emerald text-paper" : "bg-paper-deep/80 text-ink"}`}>
                <p className="whitespace-pre-line">{m.body}</p>
                <p className={`mt-1 text-[0.7rem] ${mine ? "text-paper/65" : "text-ink-soft"}`}>
                  {m.authorRole === "terapeuta" ? "Psicanalista" : "Cliente"} · {m.pending ? "enviando…" : fmt(m.createdAt)}
                </p>
              </div>
            </li>
          );
        })}
        <li ref={endRef} aria-hidden />
      </ul>

      <form onSubmit={send} className="mt-4 space-y-2" noValidate>
        <label htmlFor={`qm-${enrollmentId}`} className="sr-only">Sua mensagem</label>
        <textarea id={`qm-${enrollmentId}`} rows={3} maxLength={4000} className="field" value={text} onChange={(e) => setText(e.target.value)} placeholder={as === "cliente" ? "Escreva sua dúvida…" : "Escreva a resposta…"} />
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
        {risk && (
          <p role="status" className="rounded-xl bg-gold-pale px-4 py-3 text-sm text-gold-deep">
            O que você escreveu é importante e sua psicanalista foi avisada. Se estiver em risco agora, ligue para o CVV no <a className="-my-2 inline-block px-1 py-2 font-semibold underline" href="tel:188">188</a> (24 horas, gratuito).
          </p>
        )}
        <button className="btn btn-primary btn-sm" disabled={busy || !text.trim()}>
          <Send size={16} aria-hidden /> {busy ? "Enviando…" : "Enviar"}
        </button>
      </form>
    </section>
  );
}
