"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Bell } from "lucide-react";
import { useDB } from "@/lib/store";
import { deriveItems } from "@/lib/notifications";

const KEY = "aurora.seen.v1";
const EVT = "aurora:seen";
const subscribe = (cb: () => void) => {
  window.addEventListener(EVT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVT, cb);
    window.removeEventListener("storage", cb);
  };
};
const readSeen = () => localStorage.getItem(KEY) ?? "[]";

/** Sino do cabeçalho: pendências (somem ao resolver) e avisos (marcados como lidos). Guarda só ids lidos, nunca conteúdo. */
export function NotificationBell() {
  const db = useDB();
  const [now, setNow] = useState(() => new Date());
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const seenRaw = useSyncExternalStore(subscribe, readSeen, () => "[]");
  const seen = new Set<string>(JSON.parse(seenRaw));

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const items = deriveItems(db, now);
  const pend = items.filter((i) => i.kind === "pendencia");
  const avisos = items.filter((i) => i.kind === "aviso");
  const unseen = avisos.filter((i) => !seen.has(i.id));
  const count = pend.length + unseen.length;

  function markAll() {
    localStorage.setItem(KEY, JSON.stringify([...new Set([...seen, ...avisos.map((i) => i.id)])].slice(-300)));
    window.dispatchEvent(new Event(EVT));
  }

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(!open)}
        aria-label={count ? `Notificações: ${count} novas` : "Notificações"}
        aria-expanded={open}
        className="relative grid h-11 w-11 place-items-center rounded-full text-emerald hover:bg-paper-deep"
      >
        <Bell size={22} aria-hidden />
        {count > 0 && <span className="absolute right-1 top-1 grid h-5 min-w-5 place-items-center rounded-full bg-gold px-1 text-[0.7rem] font-bold text-emerald">{count > 9 ? "9+" : count}</span>}
      </button>
      {open && (
        <div role="dialog" aria-label="Notificações" className="fixed inset-x-3 top-[4.5rem] z-50 max-h-[75dvh] overflow-y-auto rounded-3xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-[22rem] border border-line bg-paper p-4 shadow-[0_20px_60px_-15px_rgba(10,46,37,0.4)]">
          <div className="flex items-center justify-between">
            <p className="font-display text-2xl text-emerald">Notificações</p>
            {unseen.length > 0 && <button onClick={markAll} className="text-xs font-semibold text-emerald underline underline-offset-4">Marcar como lidas</button>}
          </div>
          {items.length === 0 && <p className="mt-4 text-sm text-ink-soft">Tudo em dia por aqui.</p>}
          {pend.length > 0 && (
            <>
              <p className="label mt-4">Pendências</p>
              <ul className="space-y-2">
                {pend.map((i) => (
                  <li key={i.id}>
                    <Link href={i.href} onClick={() => setOpen(false)} className={`block rounded-xl border p-3 text-sm ${i.tone === "alerta" ? "border-danger/50 bg-[#fbeeee]" : "border-gold/60 bg-gold-pale/50"}`}>
                      <span className="block font-semibold text-emerald">{i.title}</span>
                      <span className="text-ink-soft">{i.text}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
          {avisos.length > 0 && (
            <>
              <p className="label mt-4">Avisos</p>
              <ul className="space-y-2">
                {avisos.map((i) => (
                  <li key={i.id}>
                    <Link href={i.href} onClick={() => setOpen(false)} className={`block rounded-xl p-3 text-sm ${seen.has(i.id) ? "bg-paper-deep/50" : "border border-line bg-[#fffdf8]"}`}>
                      <span className="block font-semibold text-emerald">{i.title}{!seen.has(i.id) && <span className="ml-2 inline-block h-2 w-2 rounded-full bg-gold" aria-label="não lida" />}</span>
                      <span className="text-ink-soft">{i.text}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
