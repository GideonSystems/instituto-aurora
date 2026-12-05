"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Mark } from "@/components/Logo";
import { actions } from "@/lib/store";
import { validEmail } from "@/lib/format";

const demos = [
  { label: "Cliente (jornada em andamento)", email: "marina@exemplo.com" },
  { label: "Psicanalista Paula", email: "paula@institutoaurora.example" },
  { label: "Administração", email: "admin@institutoaurora.example" },
];

export default function Entrar() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    if (!validEmail(email)) return setError("Digite um e-mail válido, por exemplo nome@email.com.");
    setError("");
    setBusy(true);
    const res = await fetch("/api/auth/send", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: email.trim().toLowerCase() }) }).catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      setError(
        res?.status === 429
          ? "Aguarde alguns segundos antes de pedir outro código."
          : "Não conseguimos enviar o código agora. Confira o e-mail e tente de novo.",
      );
      return;
    }
    setStep("code");
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const res = await fetch("/api/auth/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: email.trim().toLowerCase(), code }) }).catch(() => null);
    setBusy(false);
    if (!res?.ok) return setError("Código incorreto ou vencido. Confira o e-mail ou peça um novo código.");
    // O AuthSync liga o login ao perfil e define o papel; vamos para a jornada e o cabeçalho leva ao painel certo.
    router.push("/jornada");
  }

  function demo(addr: string) {
    const role = actions.loginByEmail(addr);
    router.push(role === "admin" ? "/admin" : role === "terapeuta" ? "/terapeuta" : "/jornada");
  }

  return (
    <section className="mx-auto grid max-w-5xl gap-12 px-5 py-14 md:grid-cols-2 md:py-24">
      <div>
        <Mark className="h-14 w-14" tone="emerald" />
        <h1 className="mt-6 text-[2.8rem] text-emerald md:text-6xl">Entrar na sua jornada</h1>
        <p className="mt-4 max-w-sm text-ink-soft">Sem senha. Enviamos um código para o e-mail que você usou na compra.</p>
      </div>

      <div>
        {step === "email" ? (
          <form onSubmit={sendCode} noValidate className="space-y-4">
            <div>
              <label htmlFor="e" className="label">E-mail</label>
              <input id="e" type="email" inputMode="email" autoComplete="email" className="field" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            <button className="btn btn-primary w-full" disabled={busy}>{busy ? "Enviando…" : "Receber código"}</button>
            <button type="button" className="w-full text-sm text-ink-soft underline underline-offset-4" onClick={() => validEmail(email) ? (setError(""), setStep("code")) : setError("Digite o e-mail para continuar.")}>
              Já tenho um código
            </button>
          </form>
        ) : (
          <form onSubmit={verify} noValidate className="space-y-4">
            <div>
              <label htmlFor="c" className="label">Código enviado para {email}</label>
              <input id="c" inputMode="numeric" autoComplete="one-time-code" maxLength={8} className="field tabular text-center text-2xl tracking-[0.4em]" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} autoFocus />
              <p className="hint">O código chega em instantes. Olhe também a caixa de spam.</p>
            </div>
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            <button className="btn btn-primary w-full" disabled={busy || code.length < 6}>{busy ? "Entrando…" : "Entrar"}</button>
            <button type="button" className="w-full text-sm text-ink-soft underline underline-offset-4" onClick={() => { setStep("email"); setCode(""); setError(""); }}>
              Usar outro e-mail
            </button>
          </form>
        )}

        {process.env.NODE_ENV !== "production" && (
        <div className="mt-10 rounded-2xl border border-dashed border-line p-5">
          <p className="text-sm font-semibold">Modo demonstração</p>
          <p className="mt-1 text-xs text-ink-soft">Contas de teste com dados locais, sem e-mail. Não usam o banco de dados real.</p>
          <div className="mt-3 flex flex-col gap-2">
            {demos.map((d) => (
              <button key={d.email} className="btn btn-ghost btn-sm justify-start text-emerald" onClick={() => demo(d.email)}>
                {d.label}
              </button>
            ))}
          </div>
        </div>
        )}
      </div>
    </section>
  );
}
