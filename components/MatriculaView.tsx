"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ShieldCheck, TriangleAlert } from "lucide-react";
import { brl, fmtCpf, fmtPhone, validCpf, validEmail } from "@/lib/format";
import { Turnstile, TURNSTILE_SITE_KEY } from "./Turnstile";
import { findCep } from "./CheckoutView";

/** Link de matrícula: o cliente preenche a ficha e segue para o pagamento do valor combinado com a psicanalista. */
interface Info { used: false; therapist: string; cents: number; mode: "avulsa" | "mensal"; credits: number; consentVersion: string; logged: boolean }

export function MatriculaView({ id }: { id: string }) {
  const router = useRouter();
  const [info, setInfo] = useState<Info | null>(null);
  const [gone, setGone] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [cpf, setCpf] = useState("");
  const [emName, setEmName] = useState("");
  const [emPhone, setEmPhone] = useState("");
  const [addr, setAddr] = useState({ cep: "", street: "", number: "", complement: "", district: "", city: "", uf: "" });
  const [cepMsg, setCepMsg] = useState("");
  const [pw, setPw] = useState("");
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [apiError, setApiError] = useState("");
  const [busy, setBusy] = useState(false);
  const [captcha, setCaptcha] = useState("");
  const [capKey, setCapKey] = useState(0);
  const cepLast = useRef("");

  useEffect(() => {
    let alive = true;
    fetch(`/api/cobranca?i=${encodeURIComponent(id)}`, { cache: "no-store" })
      .then(async (r) => ({ ok: r.ok, d: await r.json().catch(() => ({})) }))
      .then(({ ok, d }) => {
        if (!alive) return;
        if (ok && d.used) router.replace(`/pagar/${d.enrollmentId}`);
        else if (ok) setInfo(d as Info);
        else setGone(d.error ?? "Este link de matrícula não está disponível.");
      })
      .catch(() => alive && setGone("Sem conexão. Verifique a internet e tente de novo."));
    return () => { alive = false; };
  }, [id, router]);

  const setA = (k: keyof typeof addr, v: string) => setAddr((p) => ({ ...p, [k]: v }));
  async function lookupCep(d: string) {
    if (d.length !== 8 || d === cepLast.current) return;
    cepLast.current = d;
    setCepMsg("Buscando endereço…");
    try {
      const a = await findCep(d, new AbortController().signal);
      if (!a) { setCepMsg("CEP não encontrado. Preencha o endereço."); return; }
      setAddr((p) => ({ ...p, street: a.street || p.street, district: a.district || p.district, city: a.city || p.city, uf: a.uf || p.uf }));
      setCepMsg("");
    } catch { cepLast.current = ""; setCepMsg("Não foi possível buscar o CEP. Preencha o endereço."); }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const er: string[] = [];
    if (name.trim().split(/\s+/).length < 2) er.push("Informe nome e sobrenome.");
    if (!validEmail(email)) er.push("Digite um e-mail válido, por exemplo nome@email.com.");
    if (phone.replace(/\D/g, "").length < 10) er.push("Digite o WhatsApp com DDD.");
    if (!validCpf(cpf)) er.push("Confira os 11 dígitos do CPF.");
    if (emPhone.replace(/\D/g, "").length < 10) er.push("Informe um telefone de emergência com DDD.");
    else if (emPhone.replace(/\D/g, "") === phone.replace(/\D/g, "")) er.push("O telefone de emergência deve ser de outra pessoa.");
    if (addr.cep.replace(/\D/g, "").length !== 8 || !addr.street.trim() || !addr.number.trim() || !addr.district.trim() || !addr.city.trim() || addr.uf.trim().length !== 2) er.push("Complete o endereço (CEP, rua, número, bairro, cidade e UF).");
    if (pw && (pw.length < 8 || !/[A-Za-zÀ-ÿ]/.test(pw) || !/\d/.test(pw))) er.push("A senha precisa ter pelo menos 8 caracteres, com letras e números. Ou deixe em branco para entrar só com o código enviado ao e-mail.");
    if (!consent) er.push("Para continuar, aceite o termo de consentimento.");
    setErrors(er);
    if (er.length) { requestAnimationFrame(() => document.getElementById("erros")?.focus()); return; }
    if (TURNSTILE_SITE_KEY && !captcha) { setApiError("Aguarde a verificação de segurança terminar e tente de novo."); return; }
    setBusy(true); setApiError("");
    try {
      const r = await fetch("/api/cobranca", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ op: "ficha", invite: id, name: name.trim(), email, phone, cpf, emergencyName: emName.trim(), emergencyPhone: emPhone, address: addr, consent, password: pw || undefined, captcha }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "Não foi possível concluir a matrícula.");
      window.scrollTo({ top: 0 });
      router.push(`/pagar/${d.enrollmentId}`);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Não foi possível concluir a matrícula.");
      setCaptcha(""); setCapKey((k) => k + 1); setBusy(false);
    }
  }

  if (gone) {
    return (
      <section className="mx-auto max-w-xl px-5 py-24 text-center">
        <h1 className="text-4xl text-emerald">Link indisponível</h1>
        <p className="mt-4 text-ink-soft">{gone}</p>
      </section>
    );
  }
  if (!info) return <section className="mx-auto max-w-xl px-5 py-24" aria-busy="true"><div className="h-40 animate-pulse rounded-3xl bg-line/60" /></section>;

  const mensal = info.mode === "mensal";
  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-5 py-10 md:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] md:py-16">
      <form onSubmit={submit} noValidate className="space-y-10">
        <div>
          <h1 className="text-[2.6rem] text-emerald md:text-5xl">Sua matrícula</h1>
          <p className="mt-3 text-ink-soft">Preencha a ficha uma única vez. Em seguida você faz o pagamento e já pode agendar a sua consulta.</p>
        </div>

        {errors.length > 0 && (
          <div id="erros" tabIndex={-1} role="alert" className="rounded-2xl border border-danger/40 bg-[#fbeeee] p-5 text-sm text-danger">
            <p className="flex items-center gap-2 font-semibold"><TriangleAlert size={18} aria-hidden /> Falta pouco. Corrija estes itens:</p>
            <ul className="mt-2 list-disc pl-6">{errors.map((v) => <li key={v}>{v}</li>)}</ul>
          </div>
        )}

        <fieldset className="space-y-5">
          <legend className="mb-5 font-display text-3xl text-emerald">Seus dados</legend>
          <div>
            <label htmlFor="name" className="label">Nome completo</label>
            <input id="name" className="field" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="email" className="label">E-mail</label>
              <input id="email" type="email" inputMode="email" className="field" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              <p className="hint">Para onde enviamos a confirmação e os lembretes. Também serve para entrar.</p>
            </div>
            <div>
              <label htmlFor="phone" className="label">WhatsApp</label>
              <input id="phone" type="tel" inputMode="tel" className="field" autoComplete="tel" value={phone} onChange={(e) => setPhone(fmtPhone(e.target.value))} placeholder="(11) 90000-0000" />
            </div>
          </div>
          <div className="sm:max-w-xs">
            <label htmlFor="cpf" className="label">CPF</label>
            <input id="cpf" inputMode="numeric" className="field tabular" value={cpf} onChange={(e) => setCpf(fmtCpf(e.target.value))} placeholder="000.000.000-00" />
            <p className="hint">Necessário para a cobrança e para o seu prontuário. Guardado criptografado.</p>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="emname" className="label">Contato de emergência <span className="font-normal text-ink-soft">(nome)</span></label>
              <input id="emname" className="field" value={emName} onChange={(e) => setEmName(e.target.value)} placeholder="Quem podemos chamar" />
            </div>
            <div>
              <label htmlFor="emphone" className="label">Telefone de emergência</label>
              <input id="emphone" type="tel" inputMode="tel" className="field" value={emPhone} onChange={(e) => setEmPhone(fmtPhone(e.target.value))} placeholder="(11) 90000-0000" />
            </div>
          </div>
        </fieldset>

        <fieldset className="space-y-5">
          <legend className="mb-5 font-display text-3xl text-emerald">Endereço</legend>
          <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <div>
              <label htmlFor="cep" className="label">CEP</label>
              <input id="cep" inputMode="numeric" autoComplete="postal-code" className="field tabular" value={addr.cep} placeholder="00000-000"
                onChange={(e) => { const v = e.target.value.replace(/\D/g, "").slice(0, 8); setA("cep", v.length > 5 ? `${v.slice(0, 5)}-${v.slice(5)}` : v); void lookupCep(v); }} />
              <p className="hint" role="status">{cepMsg}</p>
            </div>
            <div>
              <label htmlFor="street" className="label">Rua / avenida</label>
              <input id="street" autoComplete="address-line1" className="field" value={addr.street} onChange={(e) => setA("street", e.target.value)} />
            </div>
          </div>
          <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <div>
              <label htmlFor="num" className="label">Número</label>
              <input id="num" className="field" value={addr.number} onChange={(e) => setA("number", e.target.value)} />
            </div>
            <div>
              <label htmlFor="compl" className="label">Complemento <span className="font-normal text-ink-soft">(opcional)</span></label>
              <input id="compl" autoComplete="address-line2" className="field" value={addr.complement} onChange={(e) => setA("complement", e.target.value)} />
            </div>
          </div>
          <div className="grid gap-5 sm:grid-cols-[minmax(0,2fr)_minmax(0,2fr)_minmax(0,1fr)]">
            <div>
              <label htmlFor="bairro" className="label">Bairro</label>
              <input id="bairro" className="field" value={addr.district} onChange={(e) => setA("district", e.target.value)} />
            </div>
            <div>
              <label htmlFor="cidade" className="label">Cidade</label>
              <input id="cidade" autoComplete="address-level2" className="field" value={addr.city} onChange={(e) => setA("city", e.target.value)} />
            </div>
            <div>
              <label htmlFor="uf" className="label">UF</label>
              <input id="uf" autoComplete="address-level1" maxLength={2} className="field uppercase" value={addr.uf} onChange={(e) => setA("uf", e.target.value.toUpperCase())} />
            </div>
          </div>
        </fieldset>

        {!info.logged && (
          <fieldset className="space-y-3">
            <legend className="mb-2 font-display text-3xl text-emerald">Senha de acesso <span className="text-base font-normal text-ink-soft">(opcional)</span></legend>
            <div className="sm:max-w-sm">
              <label htmlFor="pw" className="label">Senha</label>
              <input id="pw" type="password" autoComplete="new-password" className="field" value={pw} onChange={(e) => setPw(e.target.value)} aria-describedby="pw-hint" />
              <p id="pw-hint" className="hint">Mínimo de 8 caracteres, com letras e números. Se preferir, deixe em branco e entre sempre com um código enviado ao seu e-mail.</p>
            </div>
            <p className="text-sm text-ink-soft">Já tem conta? <Link href="/entrar" className="font-semibold text-emerald underline underline-offset-4">Entre primeiro</Link> e use este link de novo.</p>
          </fieldset>
        )}

        <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line bg-[#fffdf8] p-4">
          <input type="checkbox" className="mt-1.5 h-5 w-5 accent-emerald" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span className="text-sm leading-relaxed text-ink-soft">
            Tenho 18 anos ou mais e li a <Link href="/privacidade" target="_blank" className="underline underline-offset-4">Política de Privacidade</Link> e os{" "}
            <Link href="/termos" target="_blank" className="underline underline-offset-4">Termos de Uso</Link>. Consinto, de forma específica e destacada, com o tratamento dos meus dados pessoais, inclusive dados de saúde (sensíveis), pelo Instituto Aurora para a prestação do atendimento on-line (LGPD, art. 11). Posso revogar este consentimento a qualquer momento. Versão {info.consentVersion}.
          </span>
        </label>

        <Turnstile key={capKey} onToken={setCaptcha} />
        {apiError && <p role="alert" className="text-sm text-danger">{apiError}</p>}
        <button type="submit" disabled={busy} className="btn btn-primary w-full text-base sm:w-auto sm:min-w-72">{busy ? "Aguarde…" : "Continuar para o pagamento"}</button>
      </form>

      <aside className="md:sticky md:top-24 md:self-start">
        <div className="rounded-[28px] bg-emerald p-7 text-paper">
          <p className="text-sm text-paper/70">Seu atendimento{info.therapist ? ` com ${info.therapist}` : ""}</p>
          <p className="font-display text-[2.2rem] leading-none">{brl(info.cents)}{mensal && <span className="text-xl"> por mês</span>}</p>
          <p className="mt-3 text-sm text-paper/80">
            {mensal ? `Assinatura mensal no cartão: ${info.credits} consulta${info.credits > 1 ? "s" : ""} por mês, até você ou a sua psicanalista cancelarem.` : `${info.credits} consulta${info.credits > 1 ? "s" : ""} neste pagamento. Pix ou cartão.`}
          </p>
          <p className="mt-6 flex gap-2 text-xs text-paper/65">
            <ShieldCheck size={16} className="shrink-0 text-gold" aria-hidden />
            Pagamento processado pelo Mercado Pago. Nenhum dado de cartão passa por aqui.
          </p>
        </div>
      </aside>
    </div>
  );
}
