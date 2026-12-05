import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export const COOKIE = "aurora_session";
const MAX_AGE = 60 * 60 * 24 * 30;

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET ausente ou curto (mínimo 32 caracteres).");
  return s;
}
const sign = (body: string) => createHmac("sha256", secret()).update(body).digest("base64url");

export function makeToken(uid: string, email: string) {
  const body = Buffer.from(JSON.stringify({ uid, email, exp: Math.floor(Date.now() / 1000) + MAX_AGE })).toString("base64url");
  return `${body}.${sign(body)}`;
}

export function readToken(tok: string | undefined): { uid: string; email: string } | null {
  if (!tok) return null;
  const [body, sig] = tok.split(".");
  if (!body || !sig) return null;
  const good = Buffer.from(sign(body));
  const got = Buffer.from(sig);
  if (good.length !== got.length || !timingSafeEqual(good, got)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString());
    if (typeof p.exp !== "number" || p.exp < Date.now() / 1000) return null;
    return { uid: String(p.uid), email: String(p.email) };
  } catch {
    return null;
  }
}

export async function currentUser() {
  return readToken((await cookies()).get(COOKIE)?.value);
}
export async function setSessionCookie(uid: string, email: string) {
  (await cookies()).set(COOKIE, makeToken(uid, email), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: MAX_AGE,
  });
}
export async function clearSessionCookie() {
  (await cookies()).delete(COOKIE);
}

export const hashCode = (email: string, code: string) =>
  createHash("sha256").update(`${email}:${code}:${secret()}`).digest("hex");
