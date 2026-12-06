"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CreditCard, QrCode, ShieldCheck } from "lucide-react";
import { brl, fmtCpf, validCpf } from "@/lib/format";
import { PaymentStep, type Charge } from "./CheckoutView";

/** Tela do link de cobrança: o cliente confere o valor combinado e paga com Pix ou cartão. */
interface Info { firstName: string; mode: "avulsa" | "mensal"; credits: number; cents: number; pixCents: number; pixDiscountPct: number; cardOk: boolean }

export function PagarView({ id }: { id: string }) {
  const router = useRouter();
  const [info, setInfo] = useState<Info | null>(null);
  const [gone, setGone] = useState(false);
  const [method, setMethod] = useState<"pix" | "cartao">("pix");
  const [cpf, setCpf] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [charge, setCharge] = useState<Charge | null>(null);

  useEffect(() => {
    let alive = true;
    fetch(`/api/cobranca?e=${encodeURIComponent(id)}`, { cache: "no-store" })
      .then(async (r) => (r.ok ? ((await r.json()) as Info) : null))
      .then((d) => { if (!alive) return; if (d) setInfo(d); else setGone(true); })
      .catch(() => alive && setGone(true));
    return () => { alive = false; };
  }, [id]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!validCpf(cpf)) { setErr("Informe um CPF válido."); return; }
    setErr(""); setBusy(true);
    try {
      const r = await fetch("/api/cobranca", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "pagar", enrollmentId: id, method: info?.mode === "mensal" ? "cartao" : method, cpf }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setErr(d.error ?? "Não foi possível iniciar o pagamento.");
      else setCharge(d as Charge);
    } catch { setErr("Sem conexão. Verifique a internet e tente de novo."); }
    setBusy(false);
  }

  if (charge) return <PaymentStep charge={charge} onDone={() => router.push("/jornada")} onRetry={() => setCharge(null)} />;
  if (gone) {
    return (
      <section className="mx-auto max-w-xl px-5 py-24 text-center">
        <h1 className="text-4xl text-emerald">Link indisponível</h1>
        <p className="mt-4 text-ink-soft">Este link de pagamento não está mais disponível. Fale com a sua psicanalista para receber um novo.</p>
      </section>
    );
  }
  if (!info) return <section className="mx-auto max-w-xl px-5 py-24" aria-busy="true"><div className="h-40 animate-pulse rounded-3xl bg-line/60" /></section>;

  const mensal = info.mode === "mensal";
  const total = !mensal && method === "pix" ? info.pixCents : info.cents;
  return (
    <section className="mx-auto max-w-xl px-5 py-14 md:py-20">
      <p className="text-sm text-ink-soft">Instituto Aurora</p>
      <h1 className="mt-1 text-[2.6rem] leading-tight text-emerald md:text-5xl">Olá, {info.firstName}.</h1>
      <p className="mt-3 text-ink-soft">Este é o pagamento combinado com a sua psicanalista.</p>

      <div className="mt-8 rounded-[24px] border border-line bg-white/60 p-6">
        <p className="text-sm text-ink-soft">{mensal ? "Assinatura mensal" : "Valor"}</p>
        <p className="tabular font-display text-5xl text-emerald">{brl(total)}{mensal && <span className="font-sans text-base text-ink-soft"> por mês</span>}</p>
        <p className="mt-1 text-sm text-ink-soft">
          Inclui {info.credits} consulta{info.credits > 1 ? "s" : ""}{mensal ? " por mês. Cobrada todo mês no cartão, até você ou sua psicanalista cancelarem" : ""}.
        </p>
        {method === "pix" && info.pixDiscountPct > 0 && <p className="mt-1 text-sm text-ok">Já com {info.pixDiscountPct}% de desconto no Pix.</p>}
      </div>

      <form onSubmit={submit} className="mt-8 space-y-6" noValidate>
        {!mensal && <fieldset>
          <legend className="label">Forma de pagamento</legend>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {([["pix", "Pix", QrCode], ["cartao", "Cartão de crédito", CreditCard]] as const).filter(([k]) => k === "pix" || info.cardOk).map(([k, label, Icon]) => (
              <label key={k} className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-4 ${method === k ? "border-emerald bg-emerald/5" : "border-line bg-white/60"}`}>
                <input type="radio" name="forma" className="sr-only" checked={method === k} onChange={() => setMethod(k)} />
                <Icon size={20} aria-hidden /> <span className="font-medium">{label}</span>
              </label>
            ))}
          </div>
        </fieldset>}
        <div>
          <label htmlFor="cpf" className="label">CPF de quem vai pagar</label>
          <input id="cpf" inputMode="numeric" autoComplete="off" className="field" value={cpf} onChange={(e) => setCpf(fmtCpf(e.target.value))} placeholder="000.000.000-00" aria-invalid={!!err} aria-describedby={err ? "cpf-err" : "cpf-dica"} />
          <p id="cpf-dica" className="mt-1 text-xs text-ink-soft">O Mercado Pago exige o CPF para gerar o pagamento. Ele não fica guardado aqui.</p>
          {err && <p id="cpf-err" role="alert" className="mt-2 text-sm text-danger">{err}</p>}
        </div>
        <button className="btn btn-primary w-full" disabled={busy}>{busy ? "Gerando…" : !mensal && method === "pix" ? "Gerar Pix" : "Continuar para o cartão"}</button>
        <p className="flex items-center justify-center gap-2 text-xs text-ink-soft"><ShieldCheck size={14} aria-hidden /> Pagamento processado pelo Mercado Pago.</p>
      </form>
    </section>
  );
}
