import { NextResponse } from "next/server";
import { pgPool } from "@/lib/server/db";
import { getCtx } from "@/lib/server/ctx";

const NAMES = new Set(["LCP", "INP", "CLS", "FCP", "TTFB"]);
const RATINGS = new Set(["good", "needs-improvement", "poor"]);
type Row = { name: string; value: number; rating?: string; path: string; device: string };

/** Recebe as medições de velocidade do navegador (WebVitals.tsx). No máximo 10 por envio, só valores plausíveis. */
export async function POST(req: Request) {
  const text = await req.text();
  if (text.length > 4000) return new NextResponse(null, { status: 413 });
  let rows: unknown;
  try {
    rows = JSON.parse(text);
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  if (!Array.isArray(rows)) return new NextResponse(null, { status: 400 });
  const ok = (rows.slice(0, 10) as Row[]).filter((r) =>
    !!r && NAMES.has(r.name) && typeof r.value === "number" && Number.isFinite(r.value) && r.value >= 0 && r.value < 600_000 &&
    typeof r.path === "string" && /^\/[\w\-/[\]]{0,80}$/.test(r.path));
  if (ok.length) {
    const v: unknown[] = [];
    const ph = ok.map((r, i) => {
      v.push(r.name, r.value, RATINGS.has(r.rating ?? "") ? r.rating : null, r.path, r.device === "mobile" ? "mobile" : "desktop");
      return `($${i * 5 + 1}, $${i * 5 + 2}, $${i * 5 + 3}, $${i * 5 + 4}, $${i * 5 + 5})`;
    });
    await pgPool().query(`insert into public.web_vitals (name, value, rating, path, device) values ${ph.join(", ")}`, v).catch(() => null);
  }
  return new NextResponse(null, { status: 204 });
}

/** Resumo para o admin: percentil 75 de cada métrica nos últimos 7 dias (o número que o Google usa). */
export async function GET() {
  const ctx = await getCtx();
  if (ctx?.role !== "admin") return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  const { rows } = await pgPool().query(`
    select name, device, count(*)::int as n,
      percentile_cont(0.75) within group (order by value) as p75,
      round(100.0 * avg((rating = 'good')::int))::int as good
    from public.web_vitals where created_at > now() - interval '7 days'
    group by name, device order by device, name`);
  return NextResponse.json({ rows }, { headers: { "Cache-Control": "no-store" } });
}
