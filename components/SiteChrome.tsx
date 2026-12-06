"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** Áreas com estrutura própria (menu lateral etc.): nelas o cabeçalho, o rodapé e o aviso de cookies do site não aparecem. */
const OWN_SHELL = ["/admin", "/jornada", "/terapeuta"];

export const hasOwnShell = (path: string | null) => !!path && OWN_SHELL.some((p) => path === p || path.startsWith(`${p}/`));

export function SiteChrome({ children }: { children: ReactNode }) {
  return hasOwnShell(usePathname()) ? null : <>{children}</>;
}
