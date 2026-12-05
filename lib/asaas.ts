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
  const isGet = !init?.method || init.method === "GET";
  let res: Response | undefined;
  // Timeout de 10s; só repete leituras (GET). Criar cobrança nunca é repetido, para não cobrar em duplicidade.
  for (let attempt = 0; attempt < (isGet ? 3 : 1); attempt++) {
    try {
      res = await fetch(BASE + path, {
        ...init,
        headers: { "Content-Type": "application/json", "User-Agent": "instituto-aurora", access_token: key, ...(init?.headers ?? {}) },
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      });
      if (res.status < 500) break;
    } catch {
      if (attempt === (isGet ? 2 : 0)) throw new AsaasError(504, "O gateway não respondeu a tempo");
    }
    await new Promise((r) => setTimeout(r, 400 * 2 ** attempt));
  }
  if (!res) throw new AsaasError(504, "O gateway não respondeu a tempo");
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new AsaasError(res.status, body?.errors?.[0]?.description ?? `Asaas ${res.status}`);
  return body as T;
}

export interface Address { cep: string; street: string; number: string; complement?: string; district: string; city: string; uf: string }

export async function findOrCreateCustomer(c: { name: string; email: string; cpf: string; phone: string; address?: Address }) {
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
      ...(c.address ? {
        postalCode: c.address.cep.replace(/\D/g, ""), address: c.address.street, addressNumber: c.address.number,
        complement: c.address.complement || undefined, province: c.address.district,
      } : {}),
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

/** Estorno total de uma cobrança já paga. */
export const refundCharge = (paymentId: string) =>
  call<{ id: string; status: string }>(`/payments/${paymentId}/refund`, { method: "POST", body: JSON.stringify({}) });
