import { NextResponse } from "next/server";
import { pgPool } from "@/lib/server/db";
import { currentUser, setSessionCookie } from "@/lib/server/session";
import { checkPassword, cpfHash, cpfTaken, hashPassword, loginRow, tokenHash, upsertLogin, weakPassword } from "@/lib/server/auth";
import { validCpf } from "@/lib/format";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

/**
 * op "status": a pessoa logada já tem senha / CPF de acesso?
 * op "token":  o link de definir senha ainda vale? (devolve o e-mail da conta)
 * op "set":    define a senha — pelo link (token) ou logada (pede a senha atual, salvo logo após entrar por código).
 */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { op?: string; token?: string; password?: string; current?: string; cpf?: string } | null;
  if (!b) return bad("Requisição inválida.");
  const p = pgPool();

  if (b.op === "token" || (b.op === "set" && b.token)) {
    const { rows } = await p.query(
      "select t.user_id, u.email from public.password_tokens t join auth.users u on u.id = t.user_id where t.token_hash = $1 and t.used_at is null and t.expires_at > now()",
      [tokenHash(String(b.token ?? ""))],
    );
    const tk = rows[0] as { user_id: string; email: string } | undefined;
    if (!tk) return bad("Este link venceu ou já foi usado. Peça um novo à equipe.", 410);
    if (b.op === "token") return NextResponse.json({ email: tk.email });
    const r = await apply(tk.user_id, b, true);
    if (r) return r;
    await p.query("update public.password_tokens set used_at = now() where token_hash = $1", [tokenHash(String(b.token))]);
    await setSessionCookie(tk.user_id, tk.email);
    return NextResponse.json({ ok: true });
  }

  const cu = await currentUser();
  if (!cu) return bad("Entre na sua conta primeiro.", 401);
  const row = await loginRow(cu.uid);

  if (b.op === "status") {
    const canSkipCurrent = !row?.password_hash || (!!row.reset_until && new Date(row.reset_until).getTime() > Date.now());
    return NextResponse.json({ email: cu.email, hasPassword: !!row?.password_hash, hasCpf: !!row?.cpf_hash, needsCurrent: !canSkipCurrent });
  }
  if (b.op !== "set") return bad("Operação inválida.");

  const resetOk = !!row?.reset_until && new Date(row.reset_until).getTime() > Date.now();
  if (row?.password_hash && !resetOk && !(await checkPassword(String(b.current ?? ""), row.password_hash)))
    return bad("Senha atual incorreta.", 401);
  const r = await apply(cu.uid, b, false);
  if (r) return r;
  return NextResponse.json({ ok: true });
}

/** Valida e grava senha (e CPF, se veio). Devolve uma resposta de erro, ou null se deu certo. */
async function apply(uid: string, b: { password?: string; cpf?: string }, viaToken: boolean) {
  const pw = String(b.password ?? "");
  const weak = weakPassword(pw);
  if (weak) return bad(weak);
  let cpf: string | null | undefined;
  if (b.cpf) {
    if (!validCpf(b.cpf)) return bad("CPF inválido.");
    cpf = cpfHash(b.cpf);
    if (cpf && (await cpfTaken(cpf, uid))) return bad("Este CPF já está ligado a outra conta. Fale com a equipe.");
  }
  await upsertLogin(uid, {
    password_hash: await hashPassword(pw),
    ...(cpf ? { cpf_hash: cpf } : {}),
    ...(viaToken ? { email_verified: true } : {}),
    reset_until: null, failed: 0, locked_until: null,
  });
  return null;
}
