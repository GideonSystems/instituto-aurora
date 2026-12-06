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

/** Menor cobrança que deixamos gerar (piso de segurança para o desconto do Pix). */
export const MIN_CHARGE_CENTS = 500;

/**
 * Ajuste sobre o preço de tabela, em centavos.
 * Pix: desconto (valor negativo). Cartão: assinatura mensal no Mercado Pago, sem juros (12x de preço/12).
 */
export function feeFor(method: PaymentMethod, baseCents: number, _installments: number, s: Settings) {
  // O desconto nunca leva o valor para menos que o piso.
  if (method === "pix") return -Math.min(Math.round((baseCents * (s.pixDiscountPct ?? 0)) / 100), Math.max(0, baseCents - MIN_CHARGE_CENTS));
  return 0;
}

/** Valor de cada mensalidade da assinatura no cartão (arredonda para cima, no centavo). */
export const monthlyCents = (totalCents: number, times: number) => Math.ceil(totalCents / Math.max(1, times));

export const gateway: PaymentGateway = mockGateway;

/** Preços para exibição: Pix com desconto e a parcela mais longa do cartão. */
export function priceSummary(priceCents: number, maxInstallments: number, s: Settings) {
  const pixCents = priceCents + feeFor("pix", priceCents, 1, s);
  return {
    pixCents,
    discountPct: s.pixDiscountPct ?? 0,
    installments: maxInstallments,
    parcelCents: monthlyCents(priceCents, maxInstallments),
  };
}
