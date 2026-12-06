"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { KeyRound } from "lucide-react";
import { fmtCpf, validCpf } from "@/lib/format";
import { FormSkeleton } from "@/components/Skeleton";

type Info =
  | { kind: "loading" }
  | { kind: "token"; token: string; email: string }
  | { kind: "conta"; email: string; hasPassword: boolean; hasCpf: boolean; needsCurrent: boolean }
  | { kind: "erro"; message: string };

const post = (body: unknown) =>
  fetch("/api/auth/password", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

/**
 * Criar ou trocar a senha.
 * Com o link da equipe (/entrar/senha#t=…) define a primeira senha; logada, troca a senha (e liga o CPF ao login).
 * O token vai no # para não passar pelos registros do servidor.
 */
export default function Senha() {
  const [info, setInfo] = useState<Info>({ kind: "loading" });
  const [current, setCurrent] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [cpf, setCpf] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const token = new URLSearchParams(location.hash.slice(1)).get("t");
    (async () => {
      const r = await post(token ? { op: "token", token } : { op: "status" }).catch(() => null);
      const j = await r?.json().catch(() => null);
      if (!r?.ok) {
        setInfo({ kind: "erro", message: r?.status === 401 ? "Entre na sua conta para trocar a senha." : (j?.error ?? "Sem conexão. Tente de novo.") });
        return;
      }
      setInfo(token ? { kind: "token", token, email: j.email } : { kind: "conta", ...j });
    })();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < 8 || !/[A-Za-zÀ-ÿ]/.test(pw) || !/\d/.test(pw)) return setError("A senha precisa ter pelo menos 8 caracteres, com letras e números.");
    if (pw !== pw2) return setError("As duas senhas não são iguais.");
    if (cpf && !validCpf(cpf)) return setError("CPF inválido. Confira os 11 dígitos ou deixe em branco.");
    setError("");
    setBusy(true);
    const body = info.kind === "token"
      ? { op: "set", token: info.token, password: pw, cpf: cpf || undefined }
      : { op: "set", password: pw, current: current || undefined, cpf: cpf || undefined };
    const r = await post(body).catch(() => null);
    setBusy(false);
    if (!r?.ok) {
      const j = await r?.json().catch(() => null);
      return setError(j?.error ?? "Sem conexão. Tente de novo.");
    }
    if (info.kind === "token") history.replaceState(null, "", "/entrar/senha");
    setDone(true);
  }

  if (done) {
    return (
      <Shell title="Senha salva">
        <p className="text-ink-soft">Pronto. Agora você entra com o {cpf ? "CPF ou o e-mail" : "e-mail"} e esta senha.</p>
        {/* recarrega a página para o login novo valer em todo o site */}
        <a href="/jornada" className="btn btn-primary mt-8 w-full">Continuar</a>
      </Shell>
    );
  }
  if (info.kind === "loading") return <Shell title="Senha de acesso"><FormSkeleton /></Shell>;
  if (info.kind === "erro") {
    return (
      <Shell title="Senha de acesso">
        <p role="alert" className="text-ink-soft">{info.message}</p>
        <Link href="/entrar" className="btn btn-primary mt-8 w-full">Ir para Entrar</Link>
      </Shell>
    );
  }

  const creating = info.kind === "token" || !info.hasPassword;
  const askCpf = info.kind === "token" || !info.hasCpf;
  return (
    <Shell title={creating ? "Crie sua senha" : "Trocar senha"}>
      <p className="mb-6 text-ink-soft">Conta: <strong className="text-ink">{info.email}</strong></p>
      <form onSubmit={submit} noValidate className="space-y-4">
        <input type="email" autoComplete="username" value={info.email} readOnly hidden />
        {info.kind === "conta" && info.needsCurrent && (
          <div>
            <label htmlFor="cur" className="label">Senha atual</label>
            <input id="cur" type="password" autoComplete="current-password" className="field" value={current} onChange={(e) => setCurrent(e.target.value)} />
            <p className="hint">Esqueceu? Saia, use “Esqueci minha senha” em Entrar e crie outra.</p>
          </div>
        )}
        <div>
          <label htmlFor="pw" className="label">{creating ? "Senha" : "Nova senha"}</label>
          <input id="pw" type="password" autoComplete="new-password" className="field" value={pw} onChange={(e) => setPw(e.target.value)} aria-describedby="pw-hint" />
          <p id="pw-hint" className="hint">Mínimo de 8 caracteres, com letras e números.</p>
        </div>
        <div>
          <label htmlFor="pw2" className="label">Repita a senha</label>
          <input id="pw2" type="password" autoComplete="new-password" className="field" value={pw2} onChange={(e) => setPw2(e.target.value)} />
        </div>
        {askCpf && (
          <div>
            <label htmlFor="cpf" className="label">CPF (opcional)</label>
            <input id="cpf" inputMode="numeric" className="field tabular" value={cpf} onChange={(e) => setCpf(fmtCpf(e.target.value))} placeholder="000.000.000-00" />
            <p className="hint">Preencha para poder entrar também com o CPF.</p>
          </div>
        )}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <button className="btn btn-primary w-full" disabled={busy}>{busy ? "Salvando…" : "Salvar senha"}</button>
      </form>
    </Shell>
  );
}

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mx-auto max-w-md px-5 py-14 md:py-24">
      <KeyRound size={40} className="text-gold-deep" strokeWidth={1.5} aria-hidden />
      <h1 className="mt-5 text-[2.6rem] text-emerald md:text-5xl">{title}</h1>
      <div className="mt-6">{children}</div>
    </section>
  );
}
