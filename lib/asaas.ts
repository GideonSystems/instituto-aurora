/** Adapter do Asaas (somente servidor). Docs: https://docs.asaas.com */
const BASE = process.env.ASAAS_BASE_URL ?? "https://api.asaas.com/v3";

export class AsaasError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const key = process.env.ASAAS_API_KEY;
  if (!key) throw new AsaasError(500, "ASAAS_API_KEY ausente");
  const res = await fetch(BASE + path, {
    ...init,
    headers: { "Content-Type": "application/json", "User-Agent": "instituto-aurora", access_token: key, ...(init?.headers ?? {}) },
    cache: "no-store",
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new AsaasError(res.status, body?.errors?.[0]?.description ?? `Asaas ${res.status}`);
  return body as T;
}

export async function findOrCreateCustomer(c: { name: string; email: string; cpf: string; phone: string }) {
  const cpf = c.cpf.replace(/\D/g, "");
  const found = await call<{ data: { id: string }[] }>(`/customers?cpfCnpj=${cpf}&limit=1`);
  if (found.data[0]) return found.data[0].id;
  const created = await call<{ id: string }>("/customers", {
    method: "POST",
    body: JSON.stringify({
      name: c.name,
      email: c.email,
      cpfCnpj: cpf,
      mobilePhone: c.phone.replace(/\D/g, ""),
      notificationDisabled: true, // as comunicações com o cliente são do Instituto
    }),
  });
  return created.id;
}

export interface AsaasCharge {
  id: string;
  invoiceUrl?: string;
  installment?: string;
}

/** Cobrança de Pix (à vista) ou cartão (link seguro do gateway, em até 12x). Valores em reais. */
export async function createCharge(p: {
  customer: string;
  method: "PIX" | "CREDIT_CARD";
  totalValue: number;
  installments: number;
  description: string;
  externalReference: string;
}) {
  const due = new Date(Date.now() + 24 * 3600_000).toISOString().slice(0, 10);
  const body: Record<string, unknown> = {
    customer: p.customer,
    billingType: p.method,
    dueDate: due,
    description: p.description,
    externalReference: p.externalReference,
  };
  if (p.method === "CREDIT_CARD" && p.installments > 1) {
    body.installmentCount = p.installments;
    body.totalValue = p.totalValue;
  } else {
    body.value = p.totalValue;
  }
  return call<AsaasCharge>("/payments", { method: "POST", body: JSON.stringify(body) });
}

export const getPixQr = (paymentId: string) =>
  call<{ encodedImage: string; payload: string; expirationDate?: string }>(`/payments/${paymentId}/pixQrCode`);

export const WEBHOOK_EVENTS = [
  "PAYMENT_CONFIRMED",
  "PAYMENT_RECEIVED",
  "PAYMENT_OVERDUE",
  "PAYMENT_REFUNDED",
  "PAYMENT_DELETED",
  "PAYMENT_CREDIT_CARD_CAPTURE_REFUSED",
] as const;
