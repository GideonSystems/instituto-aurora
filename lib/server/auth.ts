import "server-only";
import { createHash, createHmac, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { pgPool } from "./db";

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export const MIN_PASSWORD = 8;

/** Senha fraca? Devolve o motivo em português, ou null se está boa. */
export function weakPassword(pw: string): string | null {
  if (pw.length < MIN_PASSWORD) return `A senha precisa ter pelo menos ${MIN_PASSWORD} caracteres.`;
  if (pw.length > 200) return "Senha longa demais.";
  if (!/[A-Za-zÀ-ÿ]/.test(pw) || !/\d/.test(pw)) return "Use letras e números na senha.";
  return null;
}

export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  const key = await scryptAsync(pw.normalize("NFC"), salt, 64);
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function checkPassword(pw: string, stored: string | null | undefined) {
  const [kind, s, h] = String(stored ?? "").split("$");
  // Sem senha cadastrada: calcula mesmo assim, para o tempo de resposta não revelar se a conta existe.
  const salt = kind === "scrypt" && s ? Buffer.from(s, "base64") : randomBytes(16);
  const key = await scryptAsync(pw.normalize("NFC"), salt, 64);
  if (kind !== "scrypt" || !h) return false;
  const want = Buffer.from(h, "base64");
  return want.length === key.length && timingSafeEqual(want, key);
}

/** CPF vira HMAC com a chave do servidor: serve para achar a conta, não para recuperar o número. */
export function cpfHash(cpf: string) {
  const d = cpf.replace(/\D/g, "");
  if (d.length !== 11) return null;
  return createHmac("sha256", process.env.SESSION_SECRET ?? "").update(`cpf:${d}`).digest("hex");
}

export const tokenHash = (t: string) => createHash("sha256").update(`pwtoken:${t}`).digest("hex");

export async function userByEmail(email: string): Promise<{ id: string; email: string } | null> {
  const r = await pgPool().query("select id, email from auth.users where lower(email) = lower($1)", [email]);
  return r.rows[0] ?? null;
}

export async function createUser(email: string, name?: string) {
  const id = randomUUID();
  await pgPool().query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, email.toLowerCase(), JSON.stringify(name ? { name } : {})]);
  return id; // o gatilho cria o perfil
}

export type LoginRow = {
  user_id: string; cpf_hash: string | null; password_hash: string | null; email_verified: boolean;
  failed: number; locked_until: string | null; reset_until: string | null;
};

export async function loginRow(uid: string): Promise<LoginRow | null> {
  const r = await pgPool().query("select * from public.logins where user_id = $1", [uid]);
  return r.rows[0] ?? null;
}

/** Cria ou atualiza a linha de login (só os campos passados). */
export async function upsertLogin(uid: string, f: { password_hash?: string; cpf_hash?: string | null; email_verified?: boolean; reset_until?: string | null; failed?: number; locked_until?: string | null }) {
  const cols = Object.keys(f) as (keyof typeof f)[];
  const vals = cols.map((c) => f[c]);
  const ins = ["user_id", ...cols].join(", ");
  const ph = ["$1", ...cols.map((_, i) => `$${i + 2}`)].join(", ");
  const set = [...cols.map((c, i) => `${c} = $${i + 2}`), "updated_at = now()"].join(", ");
  await pgPool().query(`insert into public.logins (${ins}) values (${ph}) on conflict (user_id) do update set ${set}`, [uid, ...vals]);
}

/** O CPF já está ligado a outra conta? */
export async function cpfTaken(hash: string, uid?: string) {
  const r = await pgPool().query("select user_id from public.logins where cpf_hash = $1", [hash]);
  return !!r.rows[0] && r.rows[0].user_id !== uid;
}

/**
 * E-mail comprovado? Quem entrou por código ou por link da administração comprovou;
 * conta criada só com senha na compra ainda não (até entrar uma vez por código).
 */
export async function emailVerified(uid: string) {
  const row = await loginRow(uid);
  return !row || row.email_verified;
}

/** Link de uso único para definir a senha. Devolve o token em claro (só existe neste momento). */
export async function createPasswordToken(uid: string, hours = 72) {
  const t = randomBytes(24).toString("base64url");
  await pgPool().query("insert into public.password_tokens (token_hash, user_id, expires_at) values ($1, $2, now() + make_interval(hours => $3))", [tokenHash(t), uid, hours]);
  return t;
}
