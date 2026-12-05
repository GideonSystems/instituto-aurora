import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { db, pgPool } from "@/lib/server/db";
import { hashCode, setSessionCookie } from "@/lib/server/session";
import { upsertLogin } from "@/lib/server/auth";

export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { email?: string; code?: string } | null;
  const email = String(b?.email ?? "").trim().toLowerCase();
  const code = String(b?.code ?? "").trim();
  const fail = () => NextResponse.json({ error: "Código incorreto ou vencido." }, { status: 401 });
  if (!email || !/^\d{6}$/.test(code)) return fail();
  const d = db();
  const { data: row } = await d.from("auth_codes").select("*").eq("email", email).maybeSingle();
  if (!row || new Date(row.expires_at).getTime() < Date.now() || row.attempts >= 5) return fail();
  if (row.code_hash !== hashCode(email, code)) {
    await d.from("auth_codes").update({ attempts: row.attempts + 1 }).eq("email", email);
    return fail();
  }
  await d.from("auth_codes").delete().eq("email", email);
  const p = pgPool();
  const found = await p.query("select id from auth.users where lower(email) = $1", [email]);
  let uid: string = found.rows[0]?.id;
  if (!uid) {
    uid = randomUUID();
    await p.query("insert into auth.users (id, email) values ($1, $2)", [uid, email]); // o gatilho cria o perfil
  }
  // Código certo = e-mail comprovado; e libera trocar a senha sem a atual por 15 min ("esqueci a senha").
  await upsertLogin(uid, { email_verified: true, reset_until: new Date(Date.now() + 15 * 60_000).toISOString(), failed: 0, locked_until: null });
  await setSessionCookie(uid, email);
  return NextResponse.json({ ok: true });
}
