import { NextResponse } from "next/server";
import { sendMail } from "@/lib/server/mail";
import { db as getDb } from "@/lib/server/db";
import {
  MPError, cancelSubscription, checkSignature, getAuthorizedPayment, getPayment, getSubscription,
} from "@/lib/mercadopago";

/**
 * Webhook do Mercado Pago. O aviso só diz "algo mudou no recurso X": o status real é sempre relido na API
 * com o nosso token, então um aviso falso não aprova nada. Se MP_WEBHOOK_SECRET estiver configurado,
 * a assinatura (x-signature) também é conferida. Idempotente pela tabela webhook_events.
 *
 * Tópicos: payment (Pix e cada mensalidade), subscription_authorized_payment (mensalidades),
 * subscription_preapproval (mudanças na assinatura).
 */
type DB = ReturnType<typeof getDb>;
interface Pay { id: string; enrollment_id: string; status: string; method: string; installments: number; external_id: string | null }
const COLS = "id, enrollment_id, status, method, installments, external_id";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
    if (type === "payment") await onPayment(db, dataId);
    else if (type === "subscription_authorized_payment") await onAuthorized(db, dataId);
    else if (type === "subscription_preapproval") await onPreapproval(db, dataId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    // 500 faz o Mercado Pago tentar de novo mais tarde.
    console.error("mp webhook", type, dataId, err instanceof MPError ? `${err.status} ${err.message}` : err);
    if (err instanceof MPError && err.status === 404) return NextResponse.json({ ok: true, ignored: "recurso não encontrado" });
    return NextResponse.json({ error: "retry" }, { status: 500 });
  }
}

async function findPay(db: DB, ref: string | null | undefined, externalId: string | null | undefined): Promise<Pay | null> {
  if (ref && UUID.test(ref)) {
    const { data } = await db.from("payments").select(COLS).eq("id", ref).maybeSingle();
    if (data) return data as unknown as Pay;
  }
  if (externalId) {
    const { data } = await db.from("payments").select(COLS).eq("external_id", externalId).maybeSingle();
    if (data) return data as unknown as Pay;
  }
  return null;
}

/** Marca um evento como processado. Retorna false se já tinha sido. */
async function once(db: DB, id: string, paymentId: string, event: string) {
  const r = await db.from("webhook_events").insert({ id, payment_id: paymentId, event });
  return !r.error;
}

async function onPayment(db: DB, id: string) {
  const p = await getPayment(id);
  const subId = p.point_of_interaction?.transaction_data?.subscription_id ?? (p.metadata?.preapproval_id as string | undefined);
  const pay = await findPay(db, p.external_reference, subId ?? String(p.id));
  if (!pay) return;
  if (pay.method === "cartao") return applyCharge(db, pay, p.id, p.status);

  // Pix à vista.
  if (p.status === "approved") {
    if (await once(db, `mp-pay:${p.id}`, pay.id, "mp_pix_aprovado")) await activate(db, pay, `Pix ${p.id}`);
  } else if (p.status === "refunded" || p.status === "charged_back") {
    if (pay.status !== "estornado" && (await once(db, `mp-refund:${p.id}`, pay.id, "mp_estorno"))) await cancel(db, pay, `Pix ${p.id} ${p.status}`);
  } else if ((p.status === "cancelled" || p.status === "rejected") && pay.status === "pendente") {
    await db.from("payments").update({ status: "expirado" }).eq("id", pay.id);
  }
}

async function onAuthorized(db: DB, id: string) {
  const ap = await getAuthorizedPayment(id);
  const pay = await findPay(db, ap.external_reference, ap.preapproval_id);
  if (!pay || !ap.payment?.id) return;
  await applyCharge(db, pay, ap.payment.id, ap.payment.status);
}

async function onPreapproval(db: DB, id: string) {
  const sub = await getSubscription(id);
  const pay = await findPay(db, sub.external_reference, sub.id);
  if (!pay) return;
  // Assinatura cancelada antes da primeira mensalidade (ex.: cartão recusado 3 vezes): nada foi pago.
  if (sub.status === "cancelled" && pay.status === "pendente") {
    await db.from("payments").update({ status: "expirado" }).eq("id", pay.id);
    await db.from("enrollments").update({ status: "cancelada" }).eq("id", pay.enrollment_id).eq("status", "aguardando_pagamento");
    await db.from("audit_log").insert({ actor: "mercado pago (webhook)", action: "assinatura_cancelada", detail: `${sub.id} · ${pay.enrollment_id}` });
  }
}

/** Uma mensalidade da assinatura do cartão mudou de status. */
async function applyCharge(db: DB, pay: Pay, mpPaymentId: number, status: string) {
  if (status === "approved") {
    if (!(await once(db, `mp-pay:${mpPaymentId}`, pay.id, "mp_mensalidade_aprovada"))) return;
    const { count } = await db.from("webhook_events").select("id", { count: "exact", head: true })
      .eq("payment_id", pay.id).eq("event", "mp_mensalidade_aprovada");
    const n = count ?? 1;
    if (pay.status === "pendente") await activate(db, pay, `assinatura ${pay.external_id}`);
    await db.from("audit_log").insert({ actor: "mercado pago (webhook)", action: "mensalidade_aprovada", detail: `${n}/${pay.installments} · pagamento ${mpPaymentId} · ${pay.enrollment_id}` });
    // Última mensalidade paga: encerra a assinatura para nunca cobrar a mais.
    if (n >= pay.installments && pay.external_id) {
      await cancelSubscription(pay.external_id).catch((e) => console.error("mp encerrar assinatura", e));
    }
  } else if (status === "rejected") {
    if (await once(db, `mp-rej:${mpPaymentId}`, pay.id, "mp_mensalidade_recusada")) {
      await db.from("audit_log").insert({ actor: "mercado pago (webhook)", action: "mensalidade_recusada", detail: `pagamento ${mpPaymentId} · ${pay.enrollment_id}` });
    }
  } else if (status === "refunded" || status === "charged_back") {
    if (await once(db, `mp-refund:${mpPaymentId}`, pay.id, "mp_estorno")) {
      await db.from("audit_log").insert({ actor: "mercado pago (webhook)", action: "mensalidade_estornada", detail: `pagamento ${mpPaymentId} (${status}) · ${pay.enrollment_id}` });
    }
  }
}

async function activate(db: DB, pay: Pay, what: string) {
  if (pay.status === "aprovado" || pay.status === "estornado") return;
  await db.from("payments").update({ status: "aprovado" }).eq("id", pay.id);
  const { data: enr } = await db.from("enrollments").update({ status: "ativa" }).eq("id", pay.enrollment_id).select("client_email, program_id, credits_total").single();
  if (enr) {
    const { data: prog } = await db.from("programs").select("name").eq("id", enr.program_id).single();
    await sendMail(db, enr.client_email, `Bem-vinda(o) ao ${prog?.name ?? "Instituto Aurora"}`, `Seu pagamento foi confirmado e seus ${enr.credits_total} encontros estão liberados. Entre com este e-mail para agendar.`);
  }
  await db.from("audit_log").insert({ actor: "mercado pago (webhook)", action: "pagamento_aprovado", detail: `${what} · ${pay.enrollment_id}` });
}

async function cancel(db: DB, pay: Pay, what: string) {
  await db.from("payments").update({ status: "estornado" }).eq("id", pay.id);
  await db.from("enrollments").update({ status: "cancelada" }).eq("id", pay.enrollment_id);
  await db.from("audit_log").insert({ actor: "mercado pago (webhook)", action: "estorno", detail: `${what} · ${pay.enrollment_id}` });
}
