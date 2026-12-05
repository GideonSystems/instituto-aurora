"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { LogOut, Menu, X } from "lucide-react";
import { Wordmark } from "./Logo";
import { NotificationBell } from "./NotificationBell";
import { actions, useDB } from "@/lib/store";
import { supabaseBrowser } from "@/lib/supabase/browser";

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

  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-paper/90 backdrop-blur-md">
      <div className="mx-auto flex h-[68px] max-w-6xl items-center justify-between gap-4 px-5">
        <Link href="/" aria-label="Instituto Aurora — início" className="shrink-0">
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

        <div className="flex items-center gap-2">
          {s ? (
            <>
              <NotificationBell />
              <Link href={home} className="btn btn-primary btn-sm">
                <span className="hidden sm:inline">{homeLabel}</span>
                <span className="sm:hidden">{s?.role === "cliente" ? "Jornada" : s?.role === "admin" ? "Painel" : "Agenda"}</span>
              </Link>
              <button
                onClick={async () => {
                  if (s.real) await supabaseBrowser().auth.signOut();
                  actions.logout();
                }}
                className="grid h-11 w-11 place-items-center rounded-full text-ink-soft hover:bg-paper-deep hover:text-emerald sm:w-auto sm:px-3 sm:text-sm sm:font-medium"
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
        </nav>
      )}
    </header>
  );
}
