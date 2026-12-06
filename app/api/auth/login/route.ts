import { NextResponse } from "next/server";
import { pgPool } from "@/lib/server/db";
import { setSessionCookie } from "@/lib/server/session";
import { checkPassword, cpfHash, upsertLogin, type LoginRow } from "@/lib/server/auth";
import { BOT_MSG, clientIp, turnstileOk } from "@/lib/server/security";

// Limite por IP, além do bloqueio por conta.
const hits = new Map<string, number[]>();
function limited(ip: string) {
  const now = Date.now();
  const list = (hits.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  list.push(now);
  hits.set(ip, list);
  return list.length > 20;
}

const MAX_FAILS = 5;
const LOCK_MIN = 15;

/** Entrar com CPF ou e-mail + senha. A resposta de erro é sempre a mesma, exista a conta ou não. */
export async function POST(req: Request) {
  const ip = clientIp(req);
  if (limited(ip)) return NextResponse.json({ error: "Muitas tentativas. Aguarde alguns minutos." }, { status: 429 });

  const b = (await req.json().catch(() => null)) as { id?: string; password?: string; captcha?: string } | null;
  if (!(await turnstileOk(b?.captcha, ip))) return NextResponse.json({ error: BOT_MSG }, { status: 403 });
  const id = String(b?.id ?? "").trim().toLowerCase();
  const password = String(b?.password ?? "");
  const fail = () => NextResponse.json({ error: "CPF/e-mail ou senha incorretos." }, { status: 401 });
  if (!id || !password) return fail();

  const p = pgPool();
  let row: (LoginRow & { email: string }) | undefined;
  if (id.includes("@")) {
    row = (await p.query("select l.*, u.email from auth.users u join public.logins l on l.user_id = u.id where lower(u.email) = $1", [id])).rows[0];
  } else {
    const h = cpfHash(id);
    if (h) row = (await p.query("select l.*, u.email from public.logins l join auth.users u on u.id = l.user_id where l.cpf_hash = $1", [h])).rows[0];
  }

  if (row?.locked_until && new Date(row.locked_until).getTime() > Date.now()) {
    await checkPassword(password, null);
    return NextResponse.json({ error: `Conta bloqueada por excesso de tentativas. Tente de novo em ${LOCK_MIN} minutos ou entre com o código.` }, { status: 429 });
  }
  const ok = await checkPassword(password, row?.password_hash);
  if (!row || !ok) {
    if (row) {
      const failed = row.failed + 1;
      await upsertLogin(row.user_id, failed >= MAX_FAILS
        ? { failed: 0, locked_until: new Date(Date.now() + LOCK_MIN * 60_000).toISOString() }
        : { failed });
    }
    return fail();
  }
  if (row.failed || row.locked_until) await upsertLogin(row.user_id, { failed: 0, locked_until: null });
  await setSessionCookie(row.user_id, row.email);
  return NextResponse.json({ ok: true });
}
