"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Mark } from "@/components/Logo";
import { hasOwnShell } from "@/components/SiteChrome";

/**
 * Convite para pôr a Aurora na tela de início do celular, com o ícone da marca.
 * Aparece só nas áreas de quem já entrou (jornada, terapeuta, administração), só no celular
 * e só fora do app instalado. "Agora não" esconde por 14 dias.
 * Android/Chrome: botão que instala direto. iPhone: o passo a passo, porque a Apple não deixa instalar por botão.
 */

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

const KEY = "aurora-install-hint";
const DAYS = 14;

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isAndroid = () => /android/i.test(navigator.userAgent);
const standalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const dismissed = () => {
  const at = Number(localStorage.getItem(KEY) || 0);
  return Date.now() - at < DAYS * 86_400_000;
};

function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" className="inline h-[1.1em] w-[1.1em] -translate-y-px align-middle" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-label="Compartilhar">
      <path d="M12 3v12M8 7l4-4 4 4" />
      <path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
    </svg>
  );
}

export function InstallHint() {
  const path = usePathname();
  const [platform, setPlatform] = useState<"ios" | "android" | null>(null);
  const [prompt, setPrompt] = useState<InstallEvent | null>(null);

  useEffect(() => {
    if (standalone() || dismissed()) return;
    const ios = isIos();
    if (!ios && !isAndroid()) return;
    const timer = window.setTimeout(() => setPlatform(ios ? "ios" : "android"), 1200);
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallEvent);
    };
    const onInstalled = () => setPlatform(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!platform || !hasOwnShell(path)) return null;

  const close = () => {
    localStorage.setItem(KEY, String(Date.now()));
    setPlatform(null);
  };
  const install = async () => {
    if (!prompt) return;
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    if (outcome === "accepted") setPlatform(null);
    setPrompt(null);
  };

  return (
    <div
      role="dialog"
      aria-labelledby="install-title"
      className="fixed inset-x-3 z-50 rounded-2xl border border-line bg-paper p-4 shadow-[0_12px_40px_rgba(28,58,45,0.18)]"
      style={{ bottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
    >
      <div className="flex items-start gap-3">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-emerald">
          <Mark tone="negative" className="h-7 w-7" />
        </span>
        <div className="min-w-0 flex-1">
          <p id="install-title" className="font-semibold text-ink">
            Coloque a Aurora na tela de início
          </p>
          <p className="mt-1 text-sm leading-relaxed text-ink-soft">
            Ela abre como um aplicativo, com o ícone da Aurora, direto na sua área.
          </p>
        </div>
      </div>

      {platform === "ios" ? (
        <ol className="mt-3 space-y-1.5 rounded-xl bg-emerald-soft/60 p-3 text-sm text-ink">
          <li>
            1. Toque em <strong>Compartilhar</strong> <ShareIcon /> na barra do Safari.
          </li>
          <li>
            2. Role e toque em <strong>Adicionar à Tela de Início</strong>.
          </li>
          <li>
            3. Toque em <strong>Adicionar</strong>.
          </li>
        </ol>
      ) : prompt ? null : (
        <ol className="mt-3 space-y-1.5 rounded-xl bg-emerald-soft/60 p-3 text-sm text-ink">
          <li>
            1. Toque no menu <strong>⋮</strong> do navegador, no canto de cima.
          </li>
          <li>
            2. Toque em <strong>Instalar app</strong> ou <strong>Adicionar à tela inicial</strong>.
          </li>
        </ol>
      )}

      <div className="mt-3 flex gap-2">
        {platform === "android" && prompt && (
          <button type="button" onClick={() => void install()} className="btn-primary min-h-11 flex-1 rounded-full px-4 text-sm font-semibold">
            Instalar a Aurora
          </button>
        )}
        <button
          type="button"
          onClick={close}
          className={`min-h-11 rounded-full border border-line px-4 text-sm font-medium text-ink ${platform === "android" && prompt ? "" : "flex-1"}`}
        >
          {platform === "android" && prompt ? "Agora não" : "Entendi"}
        </button>
      </div>
    </div>
  );
}
