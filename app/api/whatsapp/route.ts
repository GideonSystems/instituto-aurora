import { NextResponse } from "next/server";
import { getCtx } from "@/lib/server/ctx";
import { connectQr, connectionStatus, logout, sendText } from "@/lib/server/whatsapp";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Conexão do WhatsApp do Instituto (somente admin). */
export async function POST(req: Request) {
  const ctx = await getCtx();
  if (!ctx || ctx.role !== "admin") return bad("Sem permissão.", 403);
  const b = (await req.json().catch(() => null)) as { op?: string; phone?: string } | null;
  try {
    if (b?.op === "status") return NextResponse.json(await connectionStatus());
    if (b?.op === "connect") return NextResponse.json(await connectQr());
    if (b?.op === "logout") { await logout(); return NextResponse.json({ ok: true }); }
    if (b?.op === "test") {
      const ok = await sendText(ctx.db, String(b.phone ?? ""), "Teste do Instituto Aurora: o WhatsApp do sistema está funcionando.", "teste");
      return ok ? NextResponse.json({ ok }) : bad("Não foi possível enviar. Confira o número e a conexão.");
    }
  } catch (e) {
    console.error("whatsapp", e);
    return bad("O serviço de WhatsApp não respondeu.", 502);
  }
  return bad("Operação desconhecida.");
}
