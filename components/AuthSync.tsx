"use client";

import { useEffect } from "react";
import { actions, useDB } from "@/lib/store";
import { fetchCatalog } from "@/lib/catalog";
import { coalesce } from "@/lib/coalesce";
import type { Role } from "@/lib/types";

const readSession = coalesce(() => fetch("/api/auth/session").then((r) => r.json() as Promise<{ signedIn: boolean }>));

/** Mantém o catálogo e a sessão do navegador alinhados ao servidor. */
export function AuthSync() {
  const session = useDB().session;
  const real = session?.real;
  // O catálogo só muda para o admin (ele vê também o que está oculto): para os demais, um pedido basta.
  const admin = !!real && session?.role === "admin";

  // Sessão real: lê o login do servidor e liga ao perfil/papel no servidor.
  useEffect(() => {
    let cancelled = false;

    async function apply(hasSession: boolean) {
      if (!hasSession) {
        if (actions.currentSession()?.real) actions.logout();
        return;
      }
      const res = await fetch("/api/auth/link", { method: "POST" }).catch(() => null);
      if (cancelled) return;
      if (!res?.ok) {
        // Login vencido: sai; sem rede: libera a tela com o que já existe.
        if (res?.status === 401) actions.logout();
        else await actions.refresh();
        return;
      }
      const p = (await res.json()) as { email: string; name: string; role: Role; therapistId?: string };
      actions.setSession({ email: p.email, name: p.name, role: p.role, therapistId: p.therapistId, real: true });
      await actions.refresh();
    }

    readSession().then((j) => { if (!cancelled) void apply(j.signedIn); }).catch(() => { void actions.refresh(); });
    return () => {
      cancelled = true;
    };
  }, []);

  // Dados reais (jornada, agenda, mensagens): recarrega a cada 20s enquanto a aba está aberta.
  useEffect(() => {
    if (!real) return;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void actions.refresh();
    }, 20_000);
    return () => clearInterval(t);
  }, [real]);

  // Catálogo: do banco; de novo só quando entra ou sai um admin.
  useEffect(() => {
    let alive = true;
    fetchCatalog().then((c) => alive && c && actions.setCatalog(c));
    return () => {
      alive = false;
    };
  }, [admin]);

  return null;
}
