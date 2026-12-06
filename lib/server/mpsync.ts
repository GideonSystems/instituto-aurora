import "server-only";
import { sendMail } from "./mail";
import type { db as getDb } from "./db";
import {
  cancelSubscription, getAuthorizedPayment, getPayment, getSubscription, searchAuthorizedPayments,
} from "@/lib/mercadopago";

/**
 * Aplica no banco o estado de um pagamento do Mercado Pago. Usado pelo webhook e pela conferência
 * de reserva (tela de checkout). Tudo aqui relê o status na API do MP e é idempotente:
 * - a aprovação usa update condicional (status = pendente), então dois avisos ao mesmo tempo não
 *   ativam nem mandam e-mail duas vezes;
 * - cada mensalidade é contada uma vez (webhook_events), mas a liberação da matrícula não depende disso.
 */
type DB = ReturnType<typeof getDb>;
export interface Pay { id: string; enrollment_id: string; status: string; method: string; installments: number; external_id: string | null; gateway?: string; created_at?: string; kind?: string; credits?: number }
const COLS = "id, enrollment_id, status, method, installments, external_id, gateway, created_at, kind, credits";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTOR = "mercado pago";

export async function findPay(db: DB, ref: string | null | undefined, externalId: string | null | undefined): Promise<Pay | null> {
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

/** Pagamento avulso (Pix) ou mensalidade: relê no MP e aplica. */
export async function syncPayment(db: DB, mpPaymentId: string | number) {
  const p = await getPayment(mpPaymentId);
  const subId = p.point_of_interaction?.transaction_data?.subscription_id ?? (p.metadata?.preapproval_id as string | undefined);
  const pay = await findPay(db, p.external_reference, subId ?? String(p.id));
  if (!pay) return null;
  if (pay.method === "cartao") {
    await applyCharge(db, pay, p.id, p.status);
    return pay;
  }
  if (p.status === "approved") {
    await once(db, `mp-pay:${p.id}`, pay.id, "mp_pix_aprovado");
    await activate(db, pay, `Pix ${p.id}`);
  } else if (p.status === "refunded" || p.status === "charged_back") {
    if (await once(db, `mp-refund:${p.id}`, pay.id, "mp_estorno")) await cancel(db, pay, `Pix ${p.id} ${p.status}`);
  } else if (p.status === "cancelled" || p.status === "rejected") {
    await db.from("payments").update({ status: "expirado" }).eq("id", pay.id).eq("status", "pendente");
  }
  return pay;
}

export async function syncAuthorizedPayment(db: DB, id: string) {
  const ap = await getAuthorizedPayment(id);
  const pay = await findPay(db, ap.external_reference, ap.preapproval_id);
  if (!pay || !ap.payment?.id) return;
  await applyCharge(db, pay, ap.payment.id, ap.payment.status);
}

export async function syncPreapproval(db: DB, id: string) {
  const sub = await getSubscription(id);
  const pay = await findPay(db, sub.external_reference, sub.id);
  if (!pay) return;
  // Assinatura cancelada antes da primeira mensalidade (ex.: cartão recusado 3 vezes): nada foi pago.
  if (sub.status === "cancelled" && pay.status === "pendente") {
    const { data } = await db.from("payments").update({ status: "expirado" }).eq("id", pay.id).eq("status", "pendente").select("id");
    if (!data?.length) return;
    await db.from("enrollments").update({ status: "cancelada" }).eq("id", pay.enrollment_id).eq("status", "aguardando_pagamento");
    await db.from("audit_log").insert({ actor: ACTOR, action: "assinatura_cancelada", detail: `${sub.id} · ${pay.enrollment_id}` });
  }
}

/** Uma mensalidade da assinatura do cartão mudou de status. */
async function applyCharge(db: DB, pay: Pay, mpPaymentId: number, status: string) {
  if (status === "approved") {
    // A liberação vem primeiro e é idempotente: mesmo que a contagem já exista, a matrícula é ativada.
    await activate(db, pay, `assinatura ${pay.external_id}`);
    if (!(await once(db, `mp-pay:${mpPaymentId}`, pay.id, "mp_mensalidade_aprovada"))) return;
    const { count } = await db.from("webhook_events").select("id", { count: "exact", head: true })
      .eq("payment_id", pay.id).eq("event", "mp_mensalidade_aprovada");
    const n = count ?? 1;
    // Assinatura de atendimento: cada mensalidade seguinte libera mais consultas (a 1ª foi liberada na ativação).
    if (pay.kind === "cobranca" && pay.installments === 0 && n > 1) {
      const { data: en } = await db.from("enrollments").select("credit_adjust, status").eq("id", pay.enrollment_id).single();
      if (en) await db.from("enrollments").update({ credit_adjust: (en.credit_adjust ?? 0) + (pay.credits ?? 1), ...(en.status === "concluida" || en.status === "aguardando_pagamento" ? { status: "ativa" } : {}) }).eq("id", pay.enrollment_id);
    }
    await db.from("audit_log").insert({ actor: ACTOR, action: "mensalidade_aprovada", detail: `${n}/${pay.installments} · pagamento ${mpPaymentId} · ${pay.enrollment_id}` });
    // Última mensalidade paga: encerra a assinatura para nunca cobrar a mais.
    if (pay.installments > 0 && n >= pay.installments && pay.external_id) {
      await cancelSubscription(pay.external_id).catch((e) => console.error("mp encerrar assinatura", e));
    }
  } else if (status === "rejected") {
    if (await once(db, `mp-rej:${mpPaymentId}`, pay.id, "mp_mensalidade_recusada")) {
      await db.from("audit_log").insert({ actor: ACTOR, action: "mensalidade_recusada", detail: `pagamento ${mpPaymentId} · ${pay.enrollment_id}` });
    }
  } else if (status === "refunded" || status === "charged_back") {
    if (await once(db, `mp-refund:${mpPaymentId}`, pay.id, "mp_estorno")) {
      await db.from("audit_log").insert({ actor: ACTOR, action: "mensalidade_estornada", detail: `pagamento ${mpPaymentId} (${status}) · ${pay.enrollment_id}` });
    }
  }
}

/** Aprova e libera a matrícula, uma única vez (update condicional). */
async function activate(db: DB, pay: Pay, what: string) {
  const { data: won } = await db.from("payments").update({ status: "aprovado" }).eq("id", pay.id).eq("status", "pendente").select("id");
  if (!won?.length) return; // já estava aprovado (ou estornado/expirado): nada a fazer
  pay.status = "aprovado";
  if (pay.kind === "cobranca") {
    // Cobrança avulsa: não mexe na matrícula, só avisa que o pagamento foi recebido.
    const { data: en } = await db.from("enrollments").select("client_email, credit_adjust, status").eq("id", pay.enrollment_id).single();
    // Libera as consultas combinadas pela psicanalista (por pagamento, ou por mês na assinatura; a 1ª mensalidade entra aqui).
    if (en) {
      await db.from("enrollments").update({ credit_adjust: (en.credit_adjust ?? 0) + (pay.credits ?? 1), ...(en.status === "concluida" || en.status === "aguardando_pagamento" ? { status: "ativa" } : {}) }).eq("id", pay.enrollment_id);
    }
    const { data: pr } = await db.from("payments").select("amount_cents").eq("id", pay.id).single();
    if (en) await sendMail(db, en.client_email, "Pagamento recebido", `Recebemos o seu pagamento${pr ? ` de R$ ${(pr.amount_cents / 100).toFixed(2).replace(".", ",")}` : ""}. ${pay.installments === 0 ? `Sua assinatura mensal está ativa e libera ${pay.credits ?? 1} consulta(s) por mês.` : "Você já pode agendar a sua consulta pela sua jornada."} Obrigado!`);
    await db.from("audit_log").insert({ actor: ACTOR, action: "cobranca_paga", detail: `${what} · ${pay.enrollment_id}` });
    return;
  }
  const { data: enr } = await db.from("enrollments").update({ status: "ativa" }).eq("id", pay.enrollment_id).select("client_email, program_id, credits_total").single();
  if (enr) {
    const { data: prog } = await db.from("programs").select("name").eq("id", enr.program_id).single();
    await sendMail(db, enr.client_email, `Bem-vinda(o) ao ${prog?.name ?? "Instituto Aurora"}`, `Seu pagamento foi confirmado e seus ${enr.credits_total} encontros estão liberados. Entre com este e-mail para agendar.`);
  }
  await db.from("audit_log").insert({ actor: ACTOR, action: "pagamento_aprovado", detail: `${what} · ${pay.enrollment_id}` });
}

async function cancel(db: DB, pay: Pay, what: string) {
  await db.from("payments").update({ status: "estornado" }).eq("id", pay.id);
  if (pay.kind === "cobranca") { await db.from("audit_log").insert({ actor: ACTOR, action: "cobranca_estornada", detail: `${what} · ${pay.enrollment_id}` }); return; }
  await db.from("enrollments").update({ status: "cancelada" }).eq("id", pay.enrollment_id);
  await db.from("audit_log").insert({ actor: ACTOR, action: "estorno", detail: `${what} · ${pay.enrollment_id}` });
}

/**
 * Conferência de reserva: se o aviso do MP se perder, a tela de pagamento (que consulta o status
 * a cada poucos segundos) pergunta direto ao MP. No máximo uma consulta a cada 20 s por pagamento.
 */
const lastCheck = new Map<string, number>();
export async function reconcile(db: DB, pay: Pay) {
  if (pay.status !== "pendente" || pay.gateway !== "mercadopago" || !pay.external_id) return;
  const now = Date.now();
  if (now - (lastCheck.get(pay.id) ?? 0) < 20_000) return;
  lastCheck.set(pay.id, now);
  if (lastCheck.size > 5000) lastCheck.clear();
  try {
    if (pay.method === "pix") await syncPayment(db, pay.external_id);
    else if (pay.method === "cartao") {
      const list = await searchAuthorizedPayments(pay.external_id);
      for (const ap of list) if (ap.payment?.id) await applyCharge(db, pay, ap.payment.id, ap.payment.status);
    }
  } catch (e) {
    console.error("mp conferência", pay.id, e instanceof Error ? e.message : e);
  }
}
