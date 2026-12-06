"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Cookie } from "lucide-react";

const KEY = "aurora.consent.v1";
const VERSION = 1;
const TTL = 365 * 24 * 3600_000;
const EVT = "aurora:consent";

export interface Consent { v: number; at: string; necessary: true; stats: boolean; marketing: boolean }

function read(): Consent | null {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) ?? "null") as Consent | null;
    if (!c || c.v !== VERSION || Date.now() - new Date(c.at).getTime() > TTL) return null;
    return c;
  } catch {
    return null;
  }
}

function save(stats: boolean, marketing: boolean) {
  localStorage.setItem(KEY, JSON.stringify({ v: VERSION, at: new Date().toISOString(), necessary: true, stats, marketing } satisfies Consent));
  window.dispatchEvent(new Event(EVT));
}

/** Para scripts não essenciais: só carregue se `hasConsent("stats")` for verdadeiro. */
export const hasConsent = (cat: "stats" | "marketing") => !!read()?.[cat];
export const openCookieSettings = () => window.dispatchEvent(new Event("aurora:cookies-open"));

const subscribe = (cb: () => void) => {
  window.addEventListener(EVT, cb);
  return () => window.removeEventListener(EVT, cb);
};

export function CookieConsent() {
  const decided = useSyncExternalStore(subscribe, () => (read() ? "1" : "0"), () => "1");
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState(false);
  const [stats, setStats] = useState(false);
  const [marketing, setMarketing] = useState(false);

  useEffect(() => {
    const h = () => {
      const c = read();
      setStats(!!c?.stats);
      setMarketing(!!c?.marketing);
      setCustom(true);
      setOpen(true);
    };
    window.addEventListener("aurora:cookies-open", h);
    return () => window.removeEventListener("aurora:cookies-open", h);
  }, []);

  const visible = open || decided === "0";
  const done = (s: boolean, m: boolean) => {
    save(s, m);
    setOpen(false);
    setCustom(false);
  };

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="dialog"
          aria-label="Preferências de cookies"
          aria-live="polite"
          initial={{ y: 40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 40, opacity: 0 }}
          transition={{ duration: 0.4 }}
          className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-3xl rounded-3xl border border-line bg-paper p-4 shadow-[0_20px_60px_-15px_rgba(10,46,37,0.45)] sm:p-5 md:p-6"
        >
          <div className="flex gap-4">
            <Cookie className="mt-1 hidden shrink-0 text-gold-deep sm:block" size={28} aria-hidden />
            <div className="flex-1">
              <p className="font-display text-xl text-emerald sm:text-2xl">Sua privacidade</p>
              <p className="mt-1 text-sm text-ink-soft">
                Usamos só o necessário para o site funcionar. Estatísticas e marketing ficam <strong>desligados</strong> até você permitir.{" "}
                <Link href="/cookies" className="underline underline-offset-4">Política de Cookies</Link>
                <span className="hidden sm:inline"> e <Link href="/privacidade" className="underline underline-offset-4">Política de Privacidade</Link></span>.
              </p>

              {custom && (
                <div className="mt-4 space-y-3 text-sm">
                  <label className="flex items-start gap-3 opacity-70">
                    <input type="checkbox" checked disabled className="mt-1 h-4 w-4 accent-emerald" />
                    <span><strong>Necessários</strong> (sempre ativos): sessão, jornada e preferências.</span>
                  </label>
                  <label className="flex cursor-pointer items-start gap-3">
                    <input type="checkbox" checked={stats} onChange={(e) => setStats(e.target.checked)} className="mt-1 h-4 w-4 accent-emerald" />
                    <span><strong>Estatísticas</strong>: medir desempenho e uso de forma agregada.</span>
                  </label>
                  <label className="flex cursor-pointer items-start gap-3">
                    <input type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} className="mt-1 h-4 w-4 accent-emerald" />
                    <span><strong>Marketing</strong>: anúncios e remarketing.</span>
                  </label>
                </div>
              )}

              <div className="mt-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                <button className="btn btn-primary btn-sm" onClick={() => (custom ? done(stats, marketing) : done(true, true))}>
                  {custom ? "Salvar escolhas" : "Aceitar todos"}
                </button>
                <button className="btn btn-ghost btn-sm text-emerald" onClick={() => done(false, false)}>Só o necessário</button>
                {!custom && (
                  <button className="col-span-2 min-h-11 text-sm font-semibold text-emerald underline underline-offset-4 sm:col-span-1 sm:px-3" onClick={() => setCustom(true)}>Personalizar</button>
                )}
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function CookieSettingsButton() {
  return (
    <button type="button" className="btn btn-primary btn-sm" onClick={openCookieSettings}>
      Alterar minhas preferências de cookies
    </button>
  );
}
