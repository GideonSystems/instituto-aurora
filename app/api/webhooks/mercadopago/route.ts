import { NextResponse } from "next/server";
import { db as getDb } from "@/lib/server/db";
import { MPError, checkSignature } from "@/lib/mercadopago";
import { syncAuthorizedPayment, syncPayment, syncPreapproval } from "@/lib/server/mpsync";

/**
 * Webhook do Mercado Pago. O aviso só diz "algo mudou no recurso X": o status real é sempre relido na API
 * com o nosso token, então um aviso falso não aprova nada. Se MP_WEBHOOK_SECRET estiver configurado,
 * a assinatura (x-signature) também é conferida. Idempotente pela tabela webhook_events.
 *
 * Tópicos: payment (Pix e cada mensalidade), subscription_authorized_payment (mensalidades),
 * subscription_preapproval (mudanças na assinatura).
 */

export async function POST(req: Request) {
  const url = new URL(req.url);
  const body = (await req.json().catch(() => ({}))) as { type?: string; topic?: string; action?: string; data?: { id?: string | number } };
  const type = body.type ?? body.topic ?? url.searchParams.get("type") ?? url.searchParams.get("topic") ?? "";
  const dataId = String(url.searchParams.get("data.id") ?? body.data?.id ?? url.searchParams.get("id") ?? "");
  if (!dataId || !/^[\w-]{1,64}$/.test(dataId)) return NextResponse.json({ ok: true, ignored: true });

  // A assinatura é registrada sempre; só bloqueia com MP_WEBHOOK_ENFORCE=1 (ligar depois de ver avisos reais "ok" no log).
  // Mesmo sem bloquear, um aviso falso não aprova nada: o status é relido na API do Mercado Pago.
  const sig = checkSignature(req.headers.get("x-signature"), req.headers.get("x-request-id"), dataId);
  console.log(`mp webhook ${type} ${dataId} assinatura=${sig === null ? "sem-segredo" : sig ? "ok" : "invalida"}${req.headers.get("x-signature") ? "" : " (sem cabeçalho)"}`);
  if (sig === false && process.env.MP_WEBHOOK_ENFORCE === "1") {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const db = getDb();
  try {
    if (type === "payment") await syncPayment(db, dataId);
    else if (type === "subscription_authorized_payment") await syncAuthorizedPayment(db, dataId);
    else if (type === "subscription_preapproval") await syncPreapproval(db, dataId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    // 500 faz o Mercado Pago tentar de novo mais tarde.
    console.error("mp webhook", type, dataId, err instanceof MPError ? `${err.status} ${err.message}` : err);
    if (err instanceof MPError && err.status === 404) return NextResponse.json({ ok: true, ignored: "recurso não encontrado" });
    return NextResponse.json({ error: "retry" }, { status: 500 });
  }
}
