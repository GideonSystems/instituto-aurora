"use client";

import { useEffect } from "react";
import { actions, useDB } from "@/lib/store";
import { fetchCatalog } from "@/lib/catalog";
import { supabaseBrowser } from "@/lib/supabase/browser";
import type { Role } from "@/lib/types";

/** Mantém o catálogo e a sessão do navegador alinhados ao Supabase. */
export function AuthSync() {
  const email = useDB().session?.email;
  const real = useDB().session?.real;

  // Sessão real: lê o login do Supabase e liga ao perfil/papel no servidor.
  useEffect(() => {
    const sb = supabaseBrowser();
    let cancelled = false;

    async function apply(hasSession: boolean) {
      if (!hasSession) {
        if (actions.currentSession()?.real) actions.logout();
        return;
      }
      const res = await fetch("/api/auth/link", { method: "POST" });
      if (!res.ok || cancelled) return;
      const p = (await res.json()) as { email: string; name: string; role: Role; therapistId?: string };
      actions.setSession({ email: p.email, name: p.name, role: p.role, therapistId: p.therapistId, real: true });
      await actions.refresh();
    }

    sb.auth.getSession().then(({ data }: { data: { session: unknown } }) => apply(!!data.session));
    const { data: sub } = sb.auth.onAuthStateChange((event: string, session: unknown) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT") void apply(!!session);
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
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

  // Catálogo: do banco, de novo quando o login muda (o admin enxerga também os programas ocultos).
  useEffect(() => {
    let alive = true;
    fetchCatalog().then((c) => alive && c && actions.setCatalog(c));
    return () => {
      alive = false;
    };
  }, [email, real]);

  return null;
}
