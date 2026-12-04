import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { settings as defaultSettings } from "@/lib/seed";
import type { Settings } from "@/lib/types";

export type Admin = ReturnType<typeof supabaseAdmin>;
export interface Ctx {
  db: Admin;
  userId: string;
  email: string;
  name: string;
  role: "cliente" | "terapeuta" | "admin";
  therapistRowId?: string;
}

/** Quem está pedindo (pelo cookie de login). Todo acesso a dados passa por aqui e é filtrado no servidor. */
export async function getCtx(): Promise<Ctx | null> {
  const { data } = await (await supabaseServer()).auth.getUser();
  const u = data.user;
  if (!u?.email) return null;
  const db = supabaseAdmin();
  const [{ data: p }, { data: t }] = await Promise.all([
    db.from("profiles").select("name, role").eq("id", u.id).maybeSingle(),
    db.from("therapists").select("id").eq("profile_id", u.id).maybeSingle(),
  ]);
  if (!p) return null;
  return {
    db, userId: u.id, email: u.email.toLowerCase(), name: p.name || u.email.split("@")[0],
    role: p.role as Ctx["role"], therapistRowId: t?.id,
  };
}

export async function loadSettings(db: Admin): Promise<Settings> {
  const { data } = await db.from("settings").select("key, value");
  const s = { ...defaultSettings } as Record<string, unknown>;
  (data ?? []).forEach((r) => (s[r.key] = r.value));
  return s as unknown as Settings;
}

/** A matrícula e o papel de quem pede nela. null = sem acesso. */
export async function enrollmentAccess(ctx: Ctx, enrollmentId: string) {
  const { data: e } = await ctx.db.from("enrollments").select("*").eq("id", enrollmentId).maybeSingle();
  if (!e) return null;
  const isMember = e.client_id === ctx.userId || e.partner_id === ctx.userId;
  const isTherapist = !!ctx.therapistRowId && e.therapist_id === ctx.therapistRowId;
  const isAdmin = ctx.role === "admin";
  if (!isMember && !isTherapist && !isAdmin) return null;
  return { e, isMember, isTherapist, isAdmin };
}

/* Notas clínicas: AES-256-GCM no servidor. A chave fica só em NOTES_ENCRYPTION_KEY. */
function key() {
  const k = process.env.NOTES_ENCRYPTION_KEY;
  if (!k || k.length < 64) throw new Error("NOTES_ENCRYPTION_KEY ausente");
  return Buffer.from(k.slice(0, 64), "hex");
}
/** Prefixo de bytea em hexadecimal do Postgres (barra invertida + x). */
const PGHEX = String.fromCharCode(92) + "x";
export function encryptNote(text: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return PGHEX + Buffer.concat([iv, c.getAuthTag(), enc]).toString("hex");
}
export function decryptNote(hex: string): string {
  try {
    const buf = Buffer.from(hex.startsWith(PGHEX) ? hex.slice(2) : hex, "hex");
    const d = createDecipheriv("aes-256-gcm", key(), buf.subarray(0, 12));
    d.setAuthTag(buf.subarray(12, 28));
    return Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString("utf8");
  } catch {
    return "[nota ilegível]";
  }
}

export const toLocalIso = (ts: string) => ts.replace(" ", "T").slice(0, 16);
