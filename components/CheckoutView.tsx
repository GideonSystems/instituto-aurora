"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { CheckCircle2, Copy, CreditCard, Landmark, QrCode, ShieldCheck, TriangleAlert } from "lucide-react";
import { useDB, useReady } from "@/lib/store";
import { brl, fmtCpf, fmtPhone, validCpf, validEmail } from "@/lib/format";
import { feeFor, monthlyCents } from "@/lib/payments";
import type { PaymentMethod } from "@/lib/types";
import { Turnstile, TURNSTILE_SITE_KEY } from "./Turnstile";
import { CheckoutSkeleton } from "./Skeleton";

export interface Charge {
  kind?: "cobranca";
  paymentId: string; method: "pix" | "cartao"; amountCents: number; installments: number;
  pixCode: string | null; expiresAt: string | null; programName: string; email: string; account?: "criada" | "existente" | null;
  monthlyCents?: number; publicKey?: string | null;
}

const QRCodeSVG = dynamic(() => import("qrcode.react").then((m) => m.QRCodeSVG), {
  ssr: false,
  loading: () => <div className="h-[208px] w-[208px] animate-pulse rounded-lg bg-line/70" aria-hidden />,
});


type CepAddr = { street: string; district: string; city: string; uf: string };

/**
 * Endereço pelo CEP. Primeiro a BrasilAPI v2 (consulta Correios, ViaCEP e outros); se ela falhar ou demorar mais de 4s,
 * pergunta direto ao ViaCEP. "Não encontrado" (null) só quando o ViaCEP confirma: a BrasilAPI às vezes devolve 404
 * para CEP válido quando os serviços dela estão fora. Lança erro se nenhum dos dois responder.
 */
export async function findCep(cep: string, signal: AbortSignal): Promise<CepAddr | null> {
  try {
    const r = await fetch(`https://brasilapi.com.br/api/cep/v2/${cep}`, { signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]) });
    if (r.ok) {
      const j = await r.json();
      if (j.city) return { street: j.street ?? "", district: j.neighborhood ?? "", city: j.city, uf: j.state ?? "" };
    }
  } catch (e) {
    if (signal.aborted) throw e;
  }
  const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`, { signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]) });
  const j = await r.json();
  if (j.erro) return null;
  return { street: j.logradouro ?? "", district: j.bairro ?? "", city: j.localidade ?? "", uf: j.uf ?? "" };
}

export function CheckoutView({ slug }: { slug: string }) {
  const db = useDB();
  const ready = useReady();
  const router = useRouter();
  const program = db.programs.find((p) => p.slug === slug);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [cpf, setCpf] = useState("");
  const [emName, setEmName] = useState("");
  const [emPhone, setEmPhone] = useState("");
  const [addr, setAddr] = useState({ cep: "", street: "", number: "", complement: "", district: "", city: "", uf: "" });
  const setA = (k: keyof typeof addr, v: string) => setAddr((p) => ({ ...p, [k]: v }));
  const [cepMsg, setCepMsg] = useState("");
  const cepRef = useRef<{ timer?: ReturnType<typeof setTimeout>; ctrl?: AbortController; last: string }>({ last: "" });
  const [therapistId, setTherapistId] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("pix");
  const [installments, setInstallments] = useState(1);
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [charge, setCharge] = useState<Charge | null>(null);
  const [busy, setBusy] = useState(false);
  const [apiError, setApiError] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [captcha, setCaptcha] = useState("");
  const [capKey, setCapKey] = useState(0);
  const loggedIn = !!db.session?.real;

  const therapists = useMemo(
    () => (program ? db.therapists.filter((t) => t.programIds === "all" || t.programIds.includes(program.id)) : []),
    [db.therapists, program],
  );
  const chosenTherapist = therapistId || therapists[0]?.id || "";

  if (!program) {
    if (!ready) return <CheckoutSkeleton />;
    return (
      <section className="mx-auto max-w-xl px-5 py-24 text-center">
        <h1 className="text-4xl text-emerald">Programa não encontrado</h1>
        <Link href="/#programas" className="btn btn-primary mt-8">
          Ver programas
        </Link>
      </section>
    );
  }

  /* CEP: espera 350ms parado, não repete um CEP já buscado e cancela a busca anterior (resposta velha não sobrescreve a nova). */
  function lookupCep(raw: string) {
    const d = raw.replace(/\D/g, "");
    if (cepRef.current.timer) clearTimeout(cepRef.current.timer);
    if (d.length !== 8 || d === cepRef.current.last) return;
    cepRef.current.timer = setTimeout(() => void fetchCep(d), 350);
  }

  async function fetchCep(d: string) {
    cepRef.current.ctrl?.abort();
    const ctrl = new AbortController();
    cepRef.current.ctrl = ctrl;
    cepRef.current.last = d;
    setCepMsg("Buscando endereço…");
    try {
      const a = await findCep(d, ctrl.signal);
      if (!a) { setCepMsg("CEP não encontrado. Preencha o endereço."); return; }
      setAddr((p) => ({ ...p, street: a.street || p.street, district: a.district || p.district, city: a.city || p.city, uf: a.uf || p.uf }));
      setCepMsg("");
      requestAnimationFrame(() => document.getElementById("num")?.focus());
    } catch {
      if (ctrl.signal.aborted) return;
      cepRef.current.last = "";
      setCepMsg("Não foi possível buscar o CEP. Preencha o endereço.");
    }
  }

  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- conta criada agora: recarga completa para o site ler o login
  if (charge) return <PaymentStep charge={charge} onDone={() => (charge.account === "criada" ? window.location.assign("/jornada") : router.push("/entrar"))} onRetry={() => setCharge(null)} />;

  const fee = feeFor(method, program.priceCents, installments, db.settings);
  const total = program.priceCents + fee;
  const parcel = monthlyCents(total, installments);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (name.trim().split(/\s+/).length < 2) er.name = "Informe nome e sobrenome.";
    if (!validEmail(email)) er.email = "Digite um e-mail válido, por exemplo nome@email.com.";
    if (phone.replace(/\D/g, "").length < 10) er.phone = "Digite o WhatsApp com DDD.";
    if (!validCpf(cpf)) er.cpf = "O CPF é necessário para o pagamento. Confira os 11 dígitos.";
    if (emPhone.replace(/\D/g, "").length < 10) er.emPhone = "Informe um telefone de emergência com DDD.";
    else if (emPhone.replace(/\D/g, "") === phone.replace(/\D/g, "")) er.emPhone = "O telefone de emergência deve ser de outra pessoa.";
    if (addr.cep.replace(/\D/g, "").length !== 8) er.cep = "Informe o CEP com 8 dígitos.";
    if (!addr.street.trim() || !addr.number.trim() || !addr.district.trim() || !addr.city.trim() || addr.uf.trim().length !== 2) er.addr = "Complete o endereço (rua, número, bairro, cidade e UF).";
    if (!chosenTherapist) er.therapist = "Escolha com quem você quer fazer o programa.";
    if (!loggedIn) {
      if (pw.length < 8 || !/[A-Za-zÀ-ÿ]/.test(pw) || !/\d/.test(pw)) er.pw = "Crie uma senha com pelo menos 8 caracteres, com letras e números.";
      else if (pw !== pw2) er.pw = "As duas senhas não são iguais.";
    }
    if (!consent) er.consent = "Para continuar, aceite o termo de consentimento.";
    setErrors(er);
    if (Object.keys(er).length) {
      requestAnimationFrame(() => document.getElementById("erros")?.focus());
      return;
    }
    if (TURNSTILE_SITE_KEY && !captcha) {
      setApiError("Aguarde a verificação de segurança terminar e tente de novo.");
      return;
    }
    setBusy(true);
    setApiError("");
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          programSlug: program!.slug, therapistId: chosenTherapist, name: name.trim(), email, phone, cpf,
          emergencyName: emName.trim(), emergencyPhone: emPhone, address: addr,
          method, installments: method === "cartao" ? installments : 1, consent,
          ...(loggedIn ? {} : { password: pw }),
          captcha,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Não foi possível iniciar o pagamento.");
      window.scrollTo({ top: 0 });
      setCharge(data as Charge);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Não foi possível iniciar o pagamento.");
    } finally {
      setBusy(false);
      setCaptcha("");
      setCapKey((k) => k + 1);
    }
  }

  const methods: { id: PaymentMethod; label: string; desc: string; icon: React.ReactNode; show: boolean }[] = [
    { id: "pix", label: `Pix à vista · ${db.settings.pixDiscountPct}% de desconto`, desc: "QR Code e copia e cola. Liberação imediata.", icon: <QrCode size={22} aria-hidden />, show: true },
    { id: "cartao", label: "Cartão de crédito · mensal sem juros", desc: `Em até ${program.maxInstallments}x: uma cobrança por mês, sem ocupar o limite inteiro do cartão.`, icon: <CreditCard size={22} aria-hidden />, show: true },
    { id: "pix_direto", label: "Pix direto na chave", desc: "Sem taxa. A equipe confirma o recebimento.", icon: <Landmark size={22} aria-hidden />, show: false },
  ];

  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-5 py-10 md:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] md:py-16">
      <form onSubmit={submit} noValidate className="space-y-12">
        <div>
          <h1 className="text-[2.6rem] text-emerald md:text-5xl">Comece o {program.name}</h1>
          <p className="mt-3 text-ink-soft">Uma tela só. Depois do pagamento, {program.sessions.length === 1 ? "seu encontro é liberado" : `seus ${program.sessions.length} encontros são liberados`} na hora.</p>
        </div>

        {Object.keys(errors).length > 0 && (
          <div id="erros" tabIndex={-1} role="alert" className="rounded-2xl border border-danger/40 bg-[#fbeeee] p-5 text-sm text-danger">
            <p className="flex items-center gap-2 font-semibold">
              <TriangleAlert size={18} aria-hidden /> Falta pouco. Corrija estes itens:
            </p>
            <ul className="mt-2 list-disc pl-6">
              {Object.entries(errors).map(([k, v]) => (
                <li key={k}>{v}</li>
              ))}
            </ul>
          </div>
        )}

        <fieldset className="space-y-5">
          <legend className="mb-5 font-display text-3xl text-emerald">Seus dados</legend>
          <div>
            <label htmlFor="name" className="label">Nome completo</label>
            <input id="name" className="field" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.name} />
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="email" className="label">E-mail</label>
              <input id="email" type="email" inputMode="email" className="field" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!errors.email} />
              <p className="hint">É para onde enviamos a confirmação e os lembretes. Também serve para entrar.</p>
            </div>
            <div>
              <label htmlFor="phone" className="label">WhatsApp</label>
              <input id="phone" type="tel" inputMode="tel" className="field" autoComplete="tel" value={phone} onChange={(e) => setPhone(fmtPhone(e.target.value))} placeholder="(11) 90000-0000" aria-invalid={!!errors.phone} />
            </div>
          </div>
          {(
            <div className="sm:max-w-xs">
              <label htmlFor="cpf" className="label">CPF</label>
              <input id="cpf" inputMode="numeric" className="field tabular" value={cpf} onChange={(e) => setCpf(fmtCpf(e.target.value))} placeholder="000.000.000-00" aria-invalid={!!errors.cpf} />
              <p className="hint">Exigido pelo gateway para a cobrança e para o seu prontuário. Guardado criptografado.</p>
            </div>
          )}
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="emname" className="label">Contato de emergência <span className="font-normal text-ink-soft">(nome)</span></label>
              <input id="emname" className="field" value={emName} onChange={(e) => setEmName(e.target.value)} placeholder="Quem podemos chamar" />
            </div>
            <div>
              <label htmlFor="emphone" className="label">Telefone de emergência</label>
              <input id="emphone" type="tel" inputMode="tel" className="field" value={emPhone} onChange={(e) => setEmPhone(fmtPhone(e.target.value))} placeholder="(11) 90000-0000" aria-invalid={!!errors.emPhone} />
            </div>
          </div>
        </fieldset>

        <fieldset className="space-y-5">
          <legend className="mb-5 font-display text-3xl text-emerald">Endereço</legend>
          <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <div>
              <label htmlFor="cep" className="label">CEP</label>
              <input id="cep" inputMode="numeric" autoComplete="postal-code" className="field tabular" value={addr.cep}
                onChange={(e) => { const v = e.target.value.replace(/\D/g, "").slice(0, 8); const f = v.length > 5 ? `${v.slice(0, 5)}-${v.slice(5)}` : v; setA("cep", f); lookupCep(v); }}
                placeholder="00000-000" aria-invalid={!!errors.cep} aria-describedby="cepmsg" />
              <p id="cepmsg" className="hint" role="status">{cepMsg}</p>
            </div>
            <div>
              <label htmlFor="street" className="label">Rua / avenida</label>
              <input id="street" autoComplete="address-line1" className="field" value={addr.street} onChange={(e) => setA("street", e.target.value)} aria-invalid={!!errors.addr} />
            </div>
          </div>
          <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <div>
              <label htmlFor="num" className="label">Número</label>
              <input id="num" className="field" value={addr.number} onChange={(e) => setA("number", e.target.value)} aria-invalid={!!errors.addr} />
            </div>
            <div>
              <label htmlFor="compl" className="label">Complemento <span className="font-normal text-ink-soft">(opcional)</span></label>
              <input id="compl" autoComplete="address-line2" className="field" value={addr.complement} onChange={(e) => setA("complement", e.target.value)} />
            </div>
          </div>
          <div className="grid gap-5 sm:grid-cols-[minmax(0,2fr)_minmax(0,2fr)_minmax(0,1fr)]">
            <div>
              <label htmlFor="bairro" className="label">Bairro</label>
              <input id="bairro" className="field" value={addr.district} onChange={(e) => setA("district", e.target.value)} aria-invalid={!!errors.addr} />
            </div>
            <div>
              <label htmlFor="cidade" className="label">Cidade</label>
              <input id="cidade" autoComplete="address-level2" className="field" value={addr.city} onChange={(e) => setA("city", e.target.value)} aria-invalid={!!errors.addr} />
            </div>
            <div>
              <label htmlFor="uf" className="label">UF</label>
              <input id="uf" autoComplete="address-level1" maxLength={2} className="field uppercase" value={addr.uf} onChange={(e) => setA("uf", e.target.value.toUpperCase())} aria-invalid={!!errors.addr} />
            </div>
          </div>
        </fieldset>

        {!loggedIn && (
          <fieldset className="space-y-5">
            <legend className="mb-2 font-display text-3xl text-emerald">Sua senha de acesso</legend>
            <p className="text-sm text-ink-soft">Depois você entra na sua jornada com o <strong>CPF ou o e-mail</strong> e esta senha.</p>
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="pw" className="label">Senha</label>
                <input id="pw" type="password" autoComplete="new-password" className="field" value={pw} onChange={(e) => setPw(e.target.value)} aria-invalid={!!errors.pw} aria-describedby="pw-hint" />
                <p id="pw-hint" className="hint">Mínimo de 8 caracteres, com letras e números.</p>
              </div>
              <div>
                <label htmlFor="pw2" className="label">Repita a senha</label>
                <input id="pw2" type="password" autoComplete="new-password" className="field" value={pw2} onChange={(e) => setPw2(e.target.value)} aria-invalid={!!errors.pw} />
              </div>
            </div>
            <p className="text-sm text-ink-soft">Já tem conta? <Link href="/entrar" className="font-semibold text-emerald underline underline-offset-4">Entre primeiro</Link> e a compra fica ligada a ela.</p>
          </fieldset>
        )}

        <fieldset>
          <legend className="mb-5 font-display text-3xl text-emerald">Com quem você quer fazer</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {therapists.map((t) => (
              <label
                key={t.id}
                className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition-colors ${chosenTherapist === t.id ? "border-emerald bg-emerald-soft/60" : "border-line bg-[#fffdf8] hover:border-[#b9b29a]"}`}
              >
                <input type="radio" name="therapist" className="mt-1.5 accent-emerald" checked={chosenTherapist === t.id} onChange={() => setTherapistId(t.id)} />
                <span>
                  <span className="block font-display text-2xl leading-none text-emerald">{t.name}</span>
                  <span className="mt-1 block text-sm text-ink-soft">{t.focus.join(" · ")}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-5 font-display text-3xl text-emerald">Como prefere pagar</legend>
          <div className="space-y-3">
            {methods.filter((m) => m.show).map((m) => (
              <label
                key={m.id}
                className={`flex cursor-pointer items-start gap-4 rounded-2xl border p-4 transition-colors ${method === m.id ? "border-emerald bg-emerald-soft/60" : "border-line bg-[#fffdf8] hover:border-[#b9b29a]"}`}
              >
                <input type="radio" name="method" className="mt-1.5 accent-emerald" checked={method === m.id} onChange={() => setMethod(m.id)} />
                <span className="mt-0.5 text-emerald">{m.icon}</span>
                <span className="flex-1">
                  <span className="block font-semibold">{m.label}</span>
                  <span className="block text-sm text-ink-soft">{m.desc}</span>
                  {m.id === "cartao" && method === "cartao" && (
                    <span className="mt-3 block">
                      <label htmlFor="parc" className="label">Mensalidades</label>
                      <select id="parc" className="field sm:max-w-xs" value={installments} onChange={(e) => setInstallments(Number(e.target.value))}>
                        {Array.from({ length: program.maxInstallments }, (_, i) => i + 1).map((n) => (
                          <option key={n} value={n}>
                            {n === 1 ? `1x de ${brl(program.priceCents)}` : `${n}x de ${brl(monthlyCents(program.priceCents, n))} por mês`}
                          </option>
                        ))}
                      </select>
                    </span>
                  )}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <label className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 ${errors.consent ? "border-danger" : "border-line"} bg-[#fffdf8]`}>
            <input type="checkbox" className="mt-1.5 h-5 w-5 accent-emerald" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span className="text-sm leading-relaxed text-ink-soft">
              Tenho 18 anos ou mais e li a <Link href="/privacidade" target="_blank" className="underline underline-offset-4">Política de Privacidade</Link> e os{" "}
              <Link href="/termos" target="_blank" className="underline underline-offset-4">Termos de Uso</Link>. Consinto, de forma específica e destacada, com o tratamento dos meus dados pessoais, inclusive dados de saúde (sensíveis), pelo Instituto Aurora para a prestação do atendimento on-line (LGPD, art. 11). Posso revogar este consentimento a qualquer momento. Versão {db.settings.consentVersion}.
            </span>
          </label>
        </div>

        <Turnstile key={capKey} onToken={setCaptcha} />
        {apiError && <p role="alert" className="text-sm text-danger">{apiError}</p>}
        <button type="submit" disabled={busy} className="btn btn-primary w-full text-base sm:w-auto sm:min-w-72">
          {busy ? "Aguarde…" : method === "pix" ? "Gerar Pix" : "Continuar para o cartão"}
        </button>
      </form>

      <aside className="md:sticky md:top-24 md:self-start">
        <div className="rounded-[28px] bg-emerald p-7 text-paper">
          <p className="text-sm text-paper/70">Seu programa</p>
          <p className="font-display text-[2.2rem] leading-none">{program.name}</p>
          <p className="mt-2 text-sm text-paper/75">{program.sessions.length} encontros · {program.sessionMinutes} min cada</p>
          <dl className="tabular mt-6 space-y-2 border-t border-paper/15 pt-5 text-sm">
            <div className="flex justify-between"><dt>Programa</dt><dd>{brl(program.priceCents)}</dd></div>
            {fee > 0 && <div className="flex justify-between text-paper/75"><dt>Taxa de processamento</dt><dd>{brl(fee)}</dd></div>}
            {fee < 0 && <div className="flex justify-between font-semibold text-gold"><dt>Desconto Pix ({db.settings.pixDiscountPct}%)</dt><dd>− {brl(-fee)}</dd></div>}
            <div className="flex justify-between border-t border-paper/15 pt-3 text-lg font-semibold">
              <dt>Total</dt><dd>{brl(total)}</dd>
            </div>
            {method === "cartao" && installments > 1 && (
              <p className="text-right text-paper/75">{installments}x de {brl(parcel)} por mês, sem juros</p>
            )}
          </dl>
          <p className="mt-6 flex gap-2 text-xs text-paper/65">
            <ShieldCheck size={16} className="shrink-0 text-gold" aria-hidden />
            Pagamento processado pelo Mercado Pago. Nenhum dado de cartão passa por aqui.
          </p>
        </div>
      </aside>
    </div>
  );
}

/* Formulário de cartão do próprio Mercado Pago (Card Payment Brick): os dados do cartão vão direto
   para o MP e voltam como um token de uso único. Docs: https://www.mercadopago.com.br/developers/pt/docs/checkout-bricks */
interface MPBrickController { unmount: () => void }
interface MPInstance { bricks: () => { create: (kind: string, container: string, opts: unknown) => Promise<MPBrickController> } }
declare global {
  interface Window { MercadoPago?: new (key: string, opts: { locale: string }) => MPInstance }
}

function loadMpSdk(): Promise<void> {
  if (window.MercadoPago) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://sdk.mercadopago.com/js/v2";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("sdk"));
    document.head.appendChild(s);
  });
}

function CardBrick({ charge, onSent }: { charge: Charge; onSent: () => void }) {
  const [state, setState] = useState<"carregando" | "pronto" | "erro">("carregando");
  const [error, setError] = useState("");

  useEffect(() => {
    let ctrl: MPBrickController | null = null;
    let alive = true;
    (async () => {
      try {
        await loadMpSdk();
        if (!alive || !window.MercadoPago) return;
        const mp = new window.MercadoPago(charge.publicKey!, { locale: "pt-BR" });
        ctrl = await mp.bricks().create("cardPayment", "mp-card", {
          initialization: { amount: (charge.monthlyCents ?? charge.amountCents) / 100, payer: { email: charge.email } },
          customization: {
            paymentMethods: { maxInstallments: 1, minInstallments: 1, types: { excluded: ["debit_card", "prepaid_card"] } },
            visual: { style: { theme: "default", customVariables: { baseColor: "#0A2E25" } }, texts: { formSubmit: "Assinar e pagar a 1ª mensalidade" } },
          },
          callbacks: {
            onReady: () => alive && setState("pronto"),
            onError: (e: unknown) => console.error("mp brick", e),
            onSubmit: async (formData: { token?: string }) => {
              setError("");
              const r = await fetch("/api/checkout/card", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ paymentId: charge.paymentId, token: formData.token }),
              }).catch(() => null);
              const j = await r?.json().catch(() => null);
              if (!r?.ok) {
                setError(j?.error ?? "Sem conexão. Tente de novo.");
                throw new Error("recusado"); // devolve o formulário ao estado editável
              }
              onSent();
            },
          },
        });
        if (!alive) ctrl.unmount();
      } catch {
        if (alive) setState("erro");
      }
    })();
    return () => {
      alive = false;
      try { ctrl?.unmount(); } catch {}
    };
  }, [charge, onSent]);

  return (
    <div className="mt-8">
      {state === "carregando" && <div className="h-72 animate-pulse rounded-2xl bg-line/60" aria-label="Carregando o formulário do cartão" />}
      {state === "erro" && <p role="alert" className="text-sm text-danger">Não foi possível carregar o formulário do cartão. Recarregue a página ou use o Pix.</p>}
      <div id="mp-card" />
      {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}
      <p className="mt-4 flex gap-2 text-xs text-ink-soft">
        <ShieldCheck size={16} className="shrink-0 text-emerald" aria-hidden />
        Os dados do cartão vão direto para o Mercado Pago. Eles não passam pelo Instituto.
      </p>
    </div>
  );
}

export function PaymentStep({ charge, onDone, onRetry }: { charge: Charge; onDone: () => void; onRetry: () => void }) {
  const [status, setStatus] = useState("pendente");
  const [left, setLeft] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [sent, setSent] = useState(false);
  const markSent = useCallback(() => setSent(true), []);

  const poll = useCallback(async () => {
    try {
      const r = await fetch(`/api/payments/${charge.paymentId}`, { cache: "no-store" });
      if (r.ok) setStatus((await r.json()).status);
    } catch {}
  }, [charge.paymentId]);

  // O webhook do gateway é quem aprova; aqui só consultamos o status.
  // No cartão, só consulta depois que o cartão foi enviado.
  useEffect(() => {
    if (status !== "pendente" || (charge.method === "cartao" && !sent)) return;
    const t = setInterval(poll, 8000);
    return () => clearInterval(t);
  }, [status, poll, charge.method, sent]);

  useEffect(() => {
    if (!charge.expiresAt || status !== "pendente") return;
    const tick = () => setLeft(Math.max(0, Math.round((new Date(charge.expiresAt!).getTime() - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [charge.expiresAt, status]);

  const mm = left === null ? "--" : String(Math.floor(left / 60)).padStart(2, "0");
  const ss = left === null ? "--" : String(left % 60).padStart(2, "0");
  const expired = status === "expirado" || (charge.method === "pix" && left === 0);

  if (status === "aprovado" && charge.kind === "cobranca") {
    return (
      <section className="mx-auto max-w-xl px-5 py-20 text-center">
        <CheckCircle2 size={56} className="mx-auto text-ok" strokeWidth={1.3} aria-hidden />
        <h1 className="mt-6 text-5xl text-emerald">Pagamento confirmado</h1>
        <p className="mt-4 text-ink-soft">Recebemos o seu pagamento. Obrigado! Você também recebe a confirmação por e-mail.</p>
        <button onClick={onDone} className="btn btn-primary mt-8">Ir para a minha jornada</button>
      </section>
    );
  }
  if (status === "aprovado") {
    return (
      <section className="mx-auto max-w-xl px-5 py-20 text-center">
        <CheckCircle2 size={56} className="mx-auto text-ok" strokeWidth={1.3} aria-hidden />
        <h1 className="mt-6 text-5xl text-emerald">Pagamento confirmado</h1>
        <p className="mt-4 text-ink-soft">
          Bem-vinda(o) ao {charge.programName}. Seus encontros já estão liberados.{" "}
          {charge.account === "criada"
            ? "Sua conta já está criada: é só seguir para agendar."
            : `Entre com o CPF ou o e-mail ${charge.email} para agendar.`}
        </p>
        <button onClick={onDone} className="btn btn-primary mt-8">{charge.account === "criada" ? "Ir para minha jornada" : "Entrar e agendar"}</button>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-2xl px-5 py-12 md:py-16">
      {charge.method === "pix" && (
        <>
          <h1 className="text-[2.6rem] text-emerald md:text-5xl">Pague com Pix</h1>
          {expired ? (
            <div className="mt-8 rounded-2xl border border-line bg-paper-deep/60 p-6">
              <p className="font-semibold">Este Pix expirou.</p>
              <p className="mt-1 text-sm text-ink-soft">Nada foi cobrado. Volte e gere um novo código.</p>
              <button className="btn btn-primary mt-5" onClick={onRetry}>Gerar novo Pix</button>
            </div>
          ) : (
            <div className="mt-8 grid gap-8 sm:grid-cols-[auto_1fr] sm:items-start">
              <div className="mx-auto rounded-2xl border border-line bg-white p-4">
                <QRCodeSVG value={charge.pixCode ?? ""} size={208} fgColor="#0A2E25" marginSize={0} title="QR Code do Pix" />
              </div>
              <div>
                <p className="tabular text-sm text-ink-soft">Valor</p>
                <p className="tabular font-display text-[2.6rem] leading-none text-emerald">{brl(charge.amountCents)}</p>
                <p className="tabular mt-4 text-sm">Expira em <strong className="text-emerald">{mm}:{ss}</strong></p>
                <label htmlFor="copia" className="label mt-5">Pix copia e cola</label>
                <textarea id="copia" readOnly rows={3} className="field resize-none text-xs" value={charge.pixCode ?? ""} onFocus={(e) => e.currentTarget.select()} />
                <button
                  type="button"
                  className="btn btn-ghost btn-sm mt-3 text-emerald"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(charge.pixCode ?? "");
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2500);
                    } catch {}
                  }}
                >
                  <Copy size={16} aria-hidden /> {copied ? "Código copiado" : "Copiar código"}
                </button>
                <p className="mt-5 text-sm text-ink-soft" role="status">Aguardando o pagamento… a tela atualiza sozinha.</p>
              </div>
            </div>
          )}
        </>
      )}

      {charge.method === "cartao" && (
        <>
          <h1 className="text-[2.6rem] text-emerald md:text-5xl">Pagamento com cartão</h1>
          {charge.installments === 0 ? (
            <p className="mt-4 text-ink-soft">
              Assinatura mensal de <strong className="tabular">{brl(charge.amountCents)}</strong>, cobrada uma vez por mês no seu cartão, até você ou sua psicanalista cancelarem.
            </p>
          ) : (
          <p className="mt-4 text-ink-soft">
            Assinatura mensal, sem juros: <strong className="tabular">{charge.installments}x de {brl(charge.monthlyCents ?? charge.amountCents)}</strong>, uma cobrança por mês no seu cartão
            (total {brl(charge.amountCents)}). Ela termina sozinha depois da última mensalidade.
          </p>
          )}
          {status === "expirado" ? (
            <div className="mt-8 rounded-2xl border border-line bg-paper-deep/60 p-6">
              <p className="font-semibold">O cartão não foi aprovado.</p>
              <p className="mt-1 text-sm text-ink-soft">Nada foi cobrado. Volte e tente de novo com outro cartão ou com Pix.</p>
              <button className="btn btn-primary mt-5" onClick={onRetry}>Voltar</button>
            </div>
          ) : sent ? (
            <div className="mt-8 rounded-2xl border border-line bg-paper-deep/60 p-6" role="status">
              <p className="font-semibold">Cartão autorizado.</p>
              <p className="mt-1 text-sm text-ink-soft">
                O Mercado Pago está processando a primeira mensalidade (pode levar alguns minutos). Esta tela confirma sozinha, e você também recebe um e-mail.
              </p>
            </div>
          ) : charge.publicKey ? (
            <CardBrick charge={charge} onSent={markSent} />
          ) : (
            <div className="mt-8 rounded-2xl border border-line bg-paper-deep/60 p-6">
              <p className="font-semibold">O pagamento com cartão está indisponível agora.</p>
              <p className="mt-1 text-sm text-ink-soft">Nada foi cobrado. Volte e escolha o Pix, ou tente mais tarde.</p>
              <button className="btn btn-primary mt-5" onClick={onRetry}>Voltar</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
