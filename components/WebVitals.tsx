"use client";

import { useReportWebVitals } from "next/web-vitals";

/**
 * Medição real de velocidade (Core Web Vitals) de quem usa o site: LCP, INP, CLS, FCP e TTFB.
 * Junta as medições e envia uma vez só quando a pessoa sai da página (sendBeacon não atrasa nada).
 * Sem dados pessoais: só a métrica, o tipo de página e se é celular ou computador.
 */
type Row = { name: string; value: number; rating?: string; path: string; device: string };
const queue: Row[] = [];
let hooked = false;
const seen = new Set<string>(); // cada medição uma vez só, mesmo se o componente montar duas vezes

// /programas/qualquer-coisa -> /programas/[slug], para agrupar páginas iguais.
const route = (p: string) => p.replace(/^\/(programas|checkout)\/[^/]+/, "/$1/[slug]").slice(0, 80) || "/";

function flush() {
  if (!queue.length) return;
  const body = JSON.stringify(queue.splice(0, queue.length));
  if (!navigator.sendBeacon?.("/api/vitals", new Blob([body], { type: "application/json" }))) {
    fetch("/api/vitals", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true }).catch(() => {});
  }
}

const report: Parameters<typeof useReportWebVitals>[0] = (m) => {
  if (!["LCP", "INP", "CLS", "FCP", "TTFB"].includes(m.name) || seen.has(m.id)) return;
  seen.add(m.id);
  queue.push({
    name: m.name, value: m.value, rating: m.rating, path: route(location.pathname),
    device: matchMedia("(max-width: 767px)").matches ? "mobile" : "desktop",
  });
  if (!hooked) {
    hooked = true;
    addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flush());
    addEventListener("pagehide", flush);
  }
};

export function WebVitals() {
  useReportWebVitals(report);
  return null;
}
