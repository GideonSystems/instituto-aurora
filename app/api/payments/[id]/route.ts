import { NextResponse } from "next/server";
import { db as getDb } from "@/lib/server/db";
import { reconcile, type Pay } from "@/lib/server/mpsync";

/**
 * Status de um pagamento, para a tela de checkout atualizar. Só devolve o status (o id é um UUID não adivinhável).
 * Se ainda estiver pendente, confere direto no Mercado Pago (reserva caso o aviso do webhook se perca).
 */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "id inválido" }, { status: 400 });
  const db = getDb();
  const cols = "id, enrollment_id, status, method, installments, external_id, gateway, created_at, kind, credits";
  const { data } = await db.from("payments").select(cols).eq("id", id).maybeSingle();
  if (!data) return NextResponse.json({ error: "não encontrado" }, { status: 404 });
  const pay = data as unknown as Pay;
  let status = pay.status;
  if (status === "pendente") {
    await reconcile(db, pay);
    status = (await db.from("payments").select("status").eq("id", id).maybeSingle()).data?.status ?? status;
  }
  return NextResponse.json({ status }, { headers: { "Cache-Control": "no-store" } });
}
