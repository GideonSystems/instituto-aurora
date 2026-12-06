import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Adapter do Mercado Pago (somente servidor). Docs: https://www.mercadopago.com.br/developers/pt/reference
 * - Pix à vista: POST /v1/payments (payment_method_id "pix").
 * - Cartão: assinatura mensal (POST /preapproval com card_token_id gerado no navegador pelo Brick do MP).
 * O webhook só avisa; o status real é sempre relido aqui na API com o nosso token.
 */
const BASE = "https://api.mercadopago.com";

export class MPError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function call<T>(path: string, init?: RequestInit & { idempotencyKey?: string }): Promise<T> {
  const key = process.env.MP_ACCESS_TOKEN;
  if (!key) throw new MPError(500, "MP_ACCESS_TOKEN ausente");
  const isGet = !init?.method || init.method === "GET";
  let res: Response | undefined;
  // Timeout de 15s; só repete leituras. Escritas levam X-Idempotency-Key: repetir nunca cobra em dobro.
  for (let attempt = 0; attempt < (isGet ? 3 : 1); attempt++) {
    try {
      res = await fetch(BASE + path, {
        ...init,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key}`,
          ...(init?.idempotencyKey ? { "X-Idempotency-Key": init.idempotencyKey } : {}),
          ...(init?.headers ?? {}),
        },
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      });
      if (res.status < 500) break;
    } catch {
      if (attempt === (isGet ? 2 : 0)) throw new MPError(504, "O Mercado Pago não respondeu a tempo");
    }
    await new Promise((r) => setTimeout(r, 400 * 2 ** attempt));
  }
  if (!res) throw new MPError(504, "O Mercado Pago não respondeu a tempo");
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const cause = Array.isArray(body?.cause) ? body.cause.map((c: { description?: string }) => c.description).filter(Boolean).join("; ") : "";
    throw new MPError(res.status, cause || body?.message || `Mercado Pago ${res.status}`);
  }
  return body as T;
}

const reais = (cents: number) => Math.round(cents) / 100;

/** Data no formato que o MP aceita, no fuso de Brasília. */
function brDate(ms: number) {
  return new Date(ms - 3 * 3600_000).toISOString().replace("Z", "-03:00");
}

function splitName(full: string) {
  const parts = full.trim().split(/\s+/);
  return { first_name: parts[0], last_name: parts.slice(1).join(" ") || parts[0] };
}

export interface MPPayment {
  id: number;
  status: string; // pending | approved | authorized | in_process | in_mediation | rejected | cancelled | refunded | charged_back
  status_detail?: string;
  external_reference?: string | null;
  transaction_amount?: number;
  date_of_expiration?: string | null;
  metadata?: Record<string, unknown>;
  point_of_interaction?: { transaction_data?: { qr_code?: string; qr_code_base64?: string; ticket_url?: string; subscription_id?: string } };
}

export function createPix(p: {
  amountCents: number; description: string; externalReference: string; notificationUrl?: string;
  payer: { name: string; email: string; cpf: string }; expiresAt: Date;
}) {
  return call<MPPayment>("/v1/payments", {
    method: "POST",
    idempotencyKey: `pix-${p.externalReference}`,
    body: JSON.stringify({
      transaction_amount: reais(p.amountCents),
      payment_method_id: "pix",
      description: p.description,
      external_reference: p.externalReference,
      notification_url: p.notificationUrl,
      date_of_expiration: brDate(p.expiresAt.getTime()),
      payer: {
        email: p.payer.email,
        ...splitName(p.payer.name),
        identification: { type: "CPF", number: p.payer.cpf.replace(/\D/g, "") },
      },
    }),
  });
}

export const getPayment = (id: string | number) => call<MPPayment>(`/v1/payments/${id}`);

export const refundPayment = (id: string | number) =>
  call<{ id: number; status: string }>(`/v1/payments/${id}/refunds`, { method: "POST", idempotencyKey: `refund-${id}`, body: "{}" });

export interface MPPreapproval {
  id: string;
  status: string; // pending | authorized | paused | cancelled
  external_reference?: string | null;
  next_payment_date?: string;
}

/** Assinatura mensal no cartão: `times` cobranças (0 = sem fim) de `monthlyCents`, a primeira já agora. */
export function createSubscription(p: {
  monthlyCents: number; times: number; reason: string; externalReference: string; payerEmail: string; cardToken: string; backUrl: string;
}) {
  const start = Date.now() + 60_000;
  const end = new Date(start);
  end.setMonth(end.getMonth() + p.times - 1);
  end.setDate(end.getDate() + 15); // folga: cobre a última parcela sem abrir espaço para uma a mais
  const ongoing = p.times <= 0; // 0 = assinatura mensal sem data final (até ser cancelada)
  return call<MPPreapproval>("/preapproval", {
    method: "POST",
    // Um cartão recusado pode ser trocado por outro: a chave muda junto com o token.
    idempotencyKey: `sub-${p.externalReference}-${p.cardToken.slice(0, 24)}`,
    body: JSON.stringify({
      reason: p.reason,
      external_reference: p.externalReference,
      payer_email: p.payerEmail,
      card_token_id: p.cardToken,
      back_url: p.backUrl,
      status: "authorized",
      auto_recurring: {
        frequency: 1,
        frequency_type: "months",
        transaction_amount: reais(p.monthlyCents),
        currency_id: "BRL",
        start_date: brDate(start),
        ...(ongoing ? {} : { end_date: brDate(end.getTime()) }),
      },
    }),
  });
}

export const getSubscription = (id: string) => call<MPPreapproval>(`/preapproval/${id}`);

export const cancelSubscription = (id: string) =>
  call<MPPreapproval>(`/preapproval/${id}`, { method: "PUT", body: JSON.stringify({ status: "cancelled" }) });

export interface MPAuthorizedPayment {
  id: number;
  preapproval_id: string;
  external_reference?: string | null;
  status: string; // scheduled | processed | recycling | cancelled
  payment?: { id: number; status: string; status_detail?: string };
}

export const getAuthorizedPayment = (id: string) => call<MPAuthorizedPayment>(`/authorized_payments/${id}`);

/** Mensalidades de uma assinatura (para a conferência de reserva). */
export async function searchAuthorizedPayments(preapprovalId: string) {
  const r = await call<{ results?: MPAuthorizedPayment[] }>(`/authorized_payments/search?preapproval_id=${encodeURIComponent(preapprovalId)}&limit=50`);
  return r.results ?? [];
}

/**
 * Confere a assinatura do webhook (cabeçalho x-signature "ts=…,v1=…").
 * Manifesto: "id:<data.id>;request-id:<x-request-id>;ts:<ts>;" assinado com HMAC-SHA256 pela chave secreta do painel.
 * Sem MP_WEBHOOK_SECRET configurado, retorna null (não verificado): o webhook continua seguro porque sempre relê o status na API.
 */
export function checkSignature(sig: string | null, requestId: string | null, dataId: string): boolean | null {
  const secret = process.env.MP_WEBHOOK_SECRET;
  if (!secret) return null;
  if (!sig) return false;
  const parts = Object.fromEntries(sig.split(",").map((kv) => kv.trim().split("=", 2) as [string, string]));
  if (!parts.ts || !parts.v1) return false;
  let manifest = "";
  if (dataId) manifest += `id:${/^[a-z0-9]+$/i.test(dataId) ? dataId.toLowerCase() : dataId};`;
  if (requestId) manifest += `request-id:${requestId};`;
  manifest += `ts:${parts.ts};`;
  const want = Buffer.from(createHmac("sha256", secret).update(manifest).digest("hex"));
  const got = Buffer.from(parts.v1);
  return want.length === got.length && timingSafeEqual(want, got);
}
