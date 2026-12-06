import { pgPool } from "@/lib/server/db";

/**
 * Checagem de saúde para o monitor e para o deploy: responde 200 só se o app E o banco estão de pé.
 * Barata (um "select 1" com limite de 2s) e sem dados de ninguém.
 */
export async function GET() {
  const t = Date.now();
  try {
    await Promise.race([
      pgPool().query("select 1"),
      new Promise((_, no) => setTimeout(() => no(new Error("timeout")), 2000)),
    ]);
    return Response.json({ ok: true, db: "ok", ms: Date.now() - t }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ ok: false, db: "fora" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
