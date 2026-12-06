import { brl } from "@/lib/format";
import { priceSummary } from "@/lib/payments";
import type { Settings } from "@/lib/types";

/** Preço em destaque: a mensalidade no cartão (assinatura sem juros); embaixo, pequeno, o valor cheio e o Pix com desconto. */
export function Price({ priceCents, maxInstallments, settings, tone = "light" }: { priceCents: number; maxInstallments: number; settings: Settings; tone?: "light" | "dark" }) {
  const s = priceSummary(priceCents, maxInstallments, settings);
  const dark = tone === "dark";
  const soft = dark ? "text-paper/65" : "text-ink-soft";
  return (
    <div className="tabular">
      {s.installments > 1 ? (
        <p className={`flex flex-wrap items-baseline gap-x-2 leading-none ${dark ? "text-gold" : "text-emerald"}`}>
          <span className="font-display text-[1.5rem]">{s.installments}x de</span>
          <span className="font-display text-[2.4rem]">{brl(s.parcelCents)}</span>
        </p>
      ) : (
        <p className={`font-display text-[2.4rem] leading-none ${dark ? "text-gold" : "text-emerald"}`}>{brl(priceCents)}</p>
      )}
      {s.installments > 1 && <p className={`mt-2 text-xs ${soft}`}>no cartão, sem juros (mensal) · valor {brl(priceCents)}</p>}
      {s.discountPct > 0 && s.pixCents < priceCents && (
        <p className={`mt-1 text-sm ${soft}`}>
          ou <strong className={dark ? "text-paper" : "text-ink"}>{brl(s.pixCents)}</strong> no Pix
          <span className="ml-1.5 whitespace-nowrap rounded-full bg-gold px-2 py-0.5 align-middle text-[0.65rem] font-bold uppercase tracking-wide text-emerald">{s.discountPct}% off</span>
        </p>
      )}
    </div>
  );
}
