import { NextResponse } from "next/server";
import { db as getDb } from "@/lib/server/db";
import { MPError, createSubscription } from "@/lib/mercadopago";
import { monthlyCents } from "@/lib/payments";
import { clientIp } from "@/lib/server/security";

/**
 * Segundo passo do cartão: recebe o token do cartão (gerado no navegador pelo Brick do Mercado Pago;
 * o número do cartão nunca chega aqui) e cria a assinatura mensal.
 * A matrícula só é liberada quando o webhook avisar que a primeira mensalidade foi aprovada.
 */
const hits = new Map<string, number[]>();
function limited(key: string) {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < 10 * 60_000);
  list.push(now);
  hits.set(key, list);
  return list.length > 6;
}

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { paymentId?: string; token?: string } | null;
  const paymentId = String(b?.paymentId ?? "");
  const token = String(b?.token ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(paymentId) || !/^[\w-]{8,200}$/.test(token)) return bad("Requisição inválida.");
  const ip = clientIp(req);
  if (limited(ip) || limited(paymentId)) return bad("Muitas tentativas. Aguarde alguns minutos.", 429);

  const db = getDb();
  const { data: pay } = await db.from("payments").select("id, enrollment_id, method, status, amount_cents, installments, external_id, kind").eq("id", paymentId).maybeSingle();
  if (!pay || pay.method !== "cartao") return bad("Pagamento não encontrado.", 404);
  if (pay.status !== "pendente" || pay.external_id) return bad("Este pagamento já foi enviado. Aguarde a confirmação.", 409);
  const { data: enr } = await db.from("enrollments").select("client_email, program_id, status").eq("id", pay.enrollment_id).single();
  if (!enr || (pay.kind !== "cobranca" && enr.status !== "aguardando_pagamento")) return bad("Matrícula indisponível.", 409);
  const { data: prog } = await db.from("programs").select("name").eq("id", enr.program_id).single();

  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
  try {
    const sub = await createSubscription({
      monthlyCents: monthlyCents(pay.amount_cents, pay.installments),
      times: pay.installments,
      reason: pay.kind === "cobranca" ? (pay.installments === 0 ? "Instituto Aurora — Atendimento mensal" : "Instituto Aurora — Atendimento") : `Instituto Aurora — ${prog?.name ?? "Programa"} (${pay.installments}x)`,
      externalReference: pay.id,
      payerEmail: enr.client_email,
      cardToken: token,
      backUrl: site.startsWith("https://") ? `${site}/jornada` : "https://www.mercadopago.com.br",
    });
    if (sub.status !== "authorized") {
      return bad("O cartão não foi autorizado. Confira os dados ou use outro cartão.", 402);
    }
    await db.from("payments").update({ external_id: sub.id }).eq("id", pay.id);
    await db.from("audit_log").insert({ actor: "checkout", action: "assinatura_criada", detail: `${sub.id} · ${pay.enrollment_id}` });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("mp assinatura", err instanceof MPError ? `${err.status} ${err.message}` : err);
    if (err instanceof MPError && err.status < 500) {
      return bad("O cartão foi recusado. Confira os dados ou tente outro cartão. Nada foi cobrado.", 402);
    }
    return bad("O Mercado Pago não respondeu. Nada foi cobrado; tente de novo em instantes.", 502);
  }
}
