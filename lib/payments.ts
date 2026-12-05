import type { PaymentMethod, Settings } from "./types";

/**
 * Adapter de gateway. O gateway real (Mercado Pago, Asaas, Efí…) ainda será definido a partir
 * do código legado; por enquanto o `mockGateway` simula cobranças para o fluxo funcionar de ponta a ponta.
 * Em produção, a fonte de verdade é o webhook do gateway — o polling só atualiza a tela.
 */
export interface Charge {
  externalId: string;
  pixCode?: string;
  expiresAt?: string;
}
export interface PaymentGateway {
  name: string;
  createCharge(input: { amountCents: number; method: PaymentMethod; installments: number; description: string }, settings: Settings): Charge;
}

const rand = (n: number) =>
  Array.from({ length: n }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]).join("");

export const mockGateway: PaymentGateway = {
  name: "sandbox",
  createCharge({ amountCents, method }, settings) {
    const externalId = `SBX-${rand(10)}`;
    if (method === "pix") {
      const expires = new Date(Date.now() + settings.pixExpiryMinutes * 60_000);
      const amount = (amountCents / 100).toFixed(2);
      // Formato "copia e cola" apenas ilustrativo (sandbox): não é um BR Code pagável.
      const pixCode = `00020126580014BR.GOV.BCB.PIX0136${externalId.toLowerCase()}520400005303986540${amount.length}${amount}5802BR5917INSTITUTO AURORA6009SAO PAULO62070503***6304${rand(4)}`;
      return { externalId, pixCode, expiresAt: expires.toISOString() };
    }
    return { externalId };
  },
};

/** Menor cobrança aceita pelo Asaas. */
export const MIN_CHARGE_CENTS = 500;

/** Taxa repassada ao cliente (quando ativado nas configurações). Retorna centavos. */
export function feeFor(method: PaymentMethod, baseCents: number, installments: number, s: Settings) {
  // Pix automático: desconto sobre o preço de tabela (valor negativo), no lugar de qualquer taxa.
  // O Asaas não aceita cobrança abaixo de R$ 5,00: o desconto nunca leva o valor para menos que isso.
  if (method === "pix") return -Math.min(Math.round((baseCents * (s.pixDiscountPct ?? 0)) / 100), Math.max(0, baseCents - MIN_CHARGE_CENTS));
  if (!s.passFee || method === "pix_direto") return 0;
  const pct = s.cardFeeBasePct + Math.max(0, installments - 1) * s.cardFeePerInstallmentPct;
  // Gross-up para que o Instituto receba o valor cheio depois da taxa.
  const gross = baseCents / (1 - pct / 100);
  return Math.round(gross - baseCents);
}

export const gateway: PaymentGateway = mockGateway;

/** Preços para exibição: Pix com desconto e a parcela mais longa do cartão. */
export function priceSummary(priceCents: number, maxInstallments: number, s: Settings) {
  const pixCents = priceCents + feeFor("pix", priceCents, 1, s);
  const cardTotal = priceCents + feeFor("cartao", priceCents, maxInstallments, s);
  return {
    pixCents,
    discountPct: s.pixDiscountPct ?? 0,
    installments: maxInstallments,
    parcelCents: Math.ceil(cardTotal / maxInstallments),
  };
}
