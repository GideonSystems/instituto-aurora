import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** Status de um pagamento, para a tela de checkout atualizar. Só devolve o status (o id é um UUID não adivinhável). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "id inválido" }, { status: 400 });
  const { data } = await supabaseAdmin().from("payments").select("status").eq("id", id).maybeSingle();
  if (!data) return NextResponse.json({ error: "não encontrado" }, { status: 404 });
  return NextResponse.json({ status: data.status });
}
