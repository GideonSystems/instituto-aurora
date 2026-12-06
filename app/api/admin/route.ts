import { NextResponse } from "next/server";
import { getCtx } from "@/lib/server/ctx";
import { MPError, cancelSubscription, refundPayment as mpRefund } from "@/lib/mercadopago";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Ações financeiras e de crédito: só administração, sempre registradas na auditoria. */
export async function POST(req: Request) {
  const ctx = await getCtx();
  if (!ctx) return bad("Faça login para continuar.", 401);
  if (ctx.role !== "admin") return bad("Só a administração pode fazer isso.", 403);
  const b = (await req.json().catch(() => null)) as { op?: string; enrollmentId?: string; delta?: number; reason?: string; paymentId?: string } | null;
  const { db } = ctx;

  if (b?.op === "credits") {
    const delta = Math.trunc(Number(b.delta));
    const reason = String(b.reason ?? "").trim();
    if (!b.enrollmentId || !delta || Math.abs(delta) > 20) return bad("Informe uma quantidade de créditos válida.");
    if (!reason) return bad("Informe o motivo do ajuste.");
    const { data: e } = await db.from("enrollments").select("credit_adjust, client_name, status").eq("id", b.enrollmentId).maybeSingle();
    if (!e) return bad("Matrícula não encontrada.", 404);
    await db.from("enrollments").update({ credit_adjust: e.credit_adjust + delta, ...(delta > 0 && (e.status === "concluida" || e.status === "aguardando_pagamento") ? { status: "ativa" } : {}) }).eq("id", b.enrollmentId);
    await db.from("audit_log").insert({ actor: ctx.name, action: "ajuste_creditos", detail: `${e.client_name}: ${delta > 0 ? "+" : ""}${delta} · ${reason}` });
    return NextResponse.json({ ok: true });
  }

  if (b?.op === "refund") {
    const { data: p } = await db.from("payments").select("id, status, external_id, enrollment_id, amount_cents, gateway, method, kind").eq("id", String(b.paymentId)).maybeSingle();
    if (!p) return bad("Pagamento não encontrado.", 404);
    if (p.status !== "aprovado") return bad("Só é possível estornar pagamentos aprovados.", 409);
    try {
      if (p.gateway === "mercadopago" && p.method === "cartao") {
        // Assinatura: para as próximas mensalidades e devolve as que já foram pagas.
        if (p.external_id) await cancelSubscription(p.external_id);
        const { data: paid } = await db.from("webhook_events").select("id").eq("payment_id", p.id).eq("event", "mp_mensalidade_aprovada");
        for (const ev of paid ?? []) await mpRefund(String(ev.id).replace("mp-pay:", ""));
      } else if (p.gateway === "mercadopago") {
        if (p.external_id) await mpRefund(p.external_id);
      } else return bad("Este pagamento não é do Mercado Pago: estorne pelo painel do gateway de origem.", 409);
    } catch (err) {
      const msg = err instanceof MPError ? err.message : "erro desconhecido";
      return bad(`O gateway recusou o estorno: ${msg}`, 502);
    }
    await db.from("payments").update({ status: "estornado" }).eq("id", p.id);
    if (p.kind !== "cobranca") await db.from("enrollments").update({ status: "cancelada" }).eq("id", p.enrollment_id);
    await db.from("audit_log").insert({ actor: ctx.name, action: "estorno", detail: `${p.external_id} · R$ ${(p.amount_cents / 100).toFixed(2)}` });
    return NextResponse.json({ ok: true });
  }
  return bad("Operação desconhecida.");
}
