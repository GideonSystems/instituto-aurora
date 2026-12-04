import { brl } from "@/lib/format";
import { priceSummary } from "@/lib/payments";
import type { Settings } from "@/lib/types";

/** Preço em destaque: Pix com desconto e parcelamento máximo no cartão. */
export function Price({ priceCents, maxInstallments, settings, tone = "light" }: { priceCents: number; maxInstallments: number; settings: Settings; tone?: "light" | "dark" }) {
  const s = priceSummary(priceCents, maxInstallments, settings);
  const dark = tone === "dark";
  return (
    <div className="tabular">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className={`font-display text-[2.4rem] leading-none ${dark ? "text-gold" : "text-emerald"}`}>{brl(s.pixCents)}</span>
        {s.discountPct > 0 && (
          <span className="rounded-full bg-gold px-2.5 py-1 text-[0.7rem] font-bold uppercase tracking-wide text-emerald">
            {s.discountPct}% off no Pix
          </span>
        )}
      </div>
      {s.discountPct > 0 && (
        <p className={`mt-1 text-xs ${dark ? "text-paper/60" : "text-ink-soft"}`}>
          de <s>{brl(priceCents)}</s> à vista no Pix
        </p>
      )}
      <p className={`mt-2 text-sm font-semibold ${dark ? "text-paper" : "text-ink"}`}>
        ou <span className="rounded-md bg-emerald px-1.5 py-0.5 text-paper">{s.installments}x de {brl(s.parcelCents)}</span> no cartão
      </p>
    </div>
  );
}
