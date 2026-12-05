"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { KeyRound, LogOut, Menu, X } from "lucide-react";
import { Wordmark } from "./Logo";
import { NotificationBell } from "./NotificationBell";
import { actions, useDB } from "@/lib/store";

const links = [
  { href: "/#programas", label: "Programas" },
  { href: "/#como-funciona", label: "Como funciona" },
  { href: "/#psicanalistas", label: "Psicanalistas" },
  { href: "/#duvidas", label: "Dúvidas" },
];

export function SiteHeader() {
  const db = useDB();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const s = db.session;
  const home = s?.role === "admin" ? "/admin" : s?.role === "terapeuta" ? "/terapeuta" : "/jornada";
  const homeLabel = s?.role === "admin" ? "Painel" : s?.role === "terapeuta" ? "Minha agenda" : "Minha jornada";

  // No painel e na jornada o cabeçalho é mais enxuto.
  const app = path.startsWith("/jornada") || path.startsWith("/admin") || path.startsWith("/terapeuta");

  async function signOut() {
    setOpen(false);
    if (s?.real) await fetch("/api/auth/logout", { method: "POST" });
    actions.logout();
  }

  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-paper md:bg-paper/90 md:backdrop-blur-md">
      <div className="mx-auto flex h-[68px] max-w-6xl items-center justify-between gap-2 px-4 sm:gap-4 sm:px-5">
        <Link
          href="/"
          aria-label="Instituto Aurora — início"
          className="shrink-0"
          onClick={(e) => {
            setOpen(false);
            if (path === "/") {
              // Já na home: sobe até o topo (e tira o #âncora da barra de endereço).
              e.preventDefault();
              if (location.hash) history.replaceState(null, "", "/");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }
          }}
        >
          <Wordmark />
        </Link>

        {!app && (
          <nav aria-label="Principal" className="hidden items-center gap-7 text-sm font-medium text-ink-soft md:flex">
            {links.map((l) => (
              <Link key={l.href} href={l.href} className="transition-colors hover:text-emerald">
                {l.label}
              </Link>
            ))}
          </nav>
        )}

        <div className="flex items-center gap-1 sm:gap-2">
          {s ? (
            <>
              <NotificationBell />
              <Link href={home} className="btn btn-primary btn-sm">
                <span className="hidden sm:inline">{homeLabel}</span>
                <span className="sm:hidden">{s?.role === "cliente" ? "Jornada" : s?.role === "admin" ? "Painel" : "Agenda"}</span>
              </Link>
              {s.real && (
                <Link
                  href="/entrar/senha"
                  className="hidden h-11 w-11 place-items-center rounded-full text-ink-soft hover:bg-paper-deep hover:text-emerald sm:grid"
                  aria-label="Senha de acesso"
                  title="Senha de acesso"
                >
                  <KeyRound size={19} aria-hidden />
                </Link>
              )}
              {/* Nas páginas públicas do celular, "Sair" fica dentro do menu ☰ (o cabeçalho não cabe). */}
              <button
                onClick={signOut}
                className={`${app ? "grid" : "hidden md:grid"} h-11 w-11 place-items-center rounded-full text-ink-soft hover:bg-paper-deep hover:text-emerald sm:w-auto sm:px-3 sm:text-sm sm:font-medium`}
                aria-label="Sair"
              >
                <LogOut size={20} className="sm:hidden" aria-hidden />
                <span className="hidden sm:inline">Sair</span>
              </button>
            </>
          ) : (
            <Link href="/entrar" className="btn btn-ghost btn-sm text-emerald">
              Entrar
            </Link>
          )}
          {!app && (
            <button
              className="grid h-11 w-11 place-items-center rounded-full text-emerald md:hidden"
              aria-label={open ? "Fechar menu" : "Abrir menu"}
              aria-expanded={open}
              onClick={() => setOpen(!open)}
            >
              {open ? <X size={22} /> : <Menu size={22} />}
            </button>
          )}
        </div>
      </div>
      {open && !app && (
        <nav aria-label="Principal (celular)" className="border-t border-line bg-paper px-5 pb-4 md:hidden">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              onClick={() => setOpen(false)}
              className="block border-b border-line/60 py-3.5 text-base font-medium text-ink"
            >
              {l.label}
            </Link>
          ))}
          {s?.real && (
            <Link href="/entrar/senha" onClick={() => setOpen(false)} className="flex items-center gap-2 border-b border-line/60 py-3.5 text-base font-medium text-ink">
              <KeyRound size={18} aria-hidden /> Senha de acesso
            </Link>
          )}
          {s && (
            <button onClick={signOut} className="flex w-full items-center gap-2 py-3.5 text-left text-base font-medium text-ink">
              <LogOut size={18} aria-hidden /> Sair
            </button>
          )}
        </nav>
      )}
    </header>
  );
}
