"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Mark } from "@/components/Logo";
import { actions } from "@/lib/store";
import { validEmail } from "@/lib/format";

const DEMO_CODE = "123456";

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

  function go(role: string | null) {
    if (!role) {
      setError("Não encontramos uma matrícula com este e-mail. Use o e-mail do pagamento ou escolha um programa para começar.");
      setStep("email");
      return;
    }
    router.push(role === "admin" ? "/admin" : role === "terapeuta" ? "/terapeuta" : "/jornada");
  }

  function sendCode(e: React.FormEvent) {
    e.preventDefault();
    if (!validEmail(email)) return setError("Digite um e-mail válido, por exemplo nome@email.com.");
    setError("");
    setStep("code");
  }
  function verify(e: React.FormEvent) {
    e.preventDefault();
    if (code !== DEMO_CODE) return setError("Código incorreto. No modo de demonstração, use 123456.");
    go(actions.loginByEmail(email));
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
            <button className="btn btn-primary w-full">Receber código</button>
          </form>
        ) : (
          <form onSubmit={verify} noValidate className="space-y-4">
            <div>
              <label htmlFor="c" className="label">Código enviado para {email}</label>
              <input id="c" inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="field tabular text-center text-2xl tracking-[0.5em]" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} autoFocus />
              <p className="hint">Modo de demonstração: o código é {DEMO_CODE}.</p>
            </div>
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            <button className="btn btn-primary w-full">Entrar</button>
            <button type="button" className="w-full text-sm text-ink-soft underline underline-offset-4" onClick={() => { setStep("email"); setCode(""); setError(""); }}>
              Usar outro e-mail
            </button>
          </form>
        )}

        <div className="mt-10 rounded-2xl border border-dashed border-line p-5">
          <p className="text-sm font-semibold">Contas de demonstração</p>
          <div className="mt-3 flex flex-col gap-2">
            {demos.map((d) => (
              <button key={d.email} className="btn btn-ghost btn-sm justify-start text-emerald" onClick={() => go(actions.loginByEmail(d.email))}>
                {d.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
