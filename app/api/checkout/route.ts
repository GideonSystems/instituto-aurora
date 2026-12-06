import { NextResponse } from "next/server";
import { db as getDb } from "@/lib/server/db";
import { MPError, createPix } from "@/lib/mercadopago";
import { encryptNote } from "@/lib/server/ctx";
import { BOT_MSG, clientIp, turnstileOk } from "@/lib/server/security";
import { feeFor, monthlyCents } from "@/lib/payments";
import { settings as defaults } from "@/lib/seed";
import { maskCpf, validCpf, validEmail } from "@/lib/format";
import { currentUser, setSessionCookie } from "@/lib/server/session";
import { cpfHash, cpfTaken, createUser, hashPassword, upsertLogin, userByEmail, weakPassword } from "@/lib/server/auth";
import type { Settings } from "@/lib/types";

// Limite simples por IP (best effort em ambiente serverless).
const hits = new Map<string, number[]>();
function limited(ip: string) {
  const now = Date.now();
  const list = (hits.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  list.push(now);
  hits.set(ip, list);
  return list.length > 10;
}

interface Address { cep: string; street: string; number: string; complement?: string; district: string; city: string; uf: string }

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  const ip = clientIp(req);
  if (limited(ip)) return bad("Muitas tentativas. Aguarde alguns minutos.", 429);

  const b = (await req.json().catch(() => null)) as {
    programSlug?: string; therapistId?: string; name?: string; email?: string; phone?: string;
    cpf?: string; method?: string; installments?: number; consent?: boolean;
    emergencyName?: string; emergencyPhone?: string; address?: Partial<Address>; password?: string; captcha?: string;
  } | null;
  if (!b) return bad("Requisição inválida.");
  if (!(await turnstileOk(b.captcha, ip))) return bad(BOT_MSG, 403);

  const name = (b.name ?? "").trim();
  const email = (b.email ?? "").trim().toLowerCase();
  if (name.split(/\s+/).length < 2) return bad("Informe nome e sobrenome.");
  if (!validEmail(email)) return bad("E-mail inválido.");
  if (!validCpf(b.cpf ?? "")) return bad("CPF inválido.");
  if ((b.phone ?? "").replace(/\D/g, "").length < 10) return bad("WhatsApp inválido.");
  if ((b.emergencyPhone ?? "").replace(/\D/g, "").length < 10) return bad("Telefone de emergência inválido.");
  if ((b.emergencyPhone ?? "").replace(/\D/g, "") === (b.phone ?? "").replace(/\D/g, "")) return bad("O telefone de emergência deve ser de outra pessoa.");
  const a = b.address ?? {};
  const clip = (v: unknown, n = 120) => String(v ?? "").trim().slice(0, n);
  const address: Address = {
    cep: clip(a.cep, 9), street: clip(a.street), number: clip(a.number, 20), complement: clip(a.complement, 60),
    district: clip(a.district, 80), city: clip(a.city, 80), uf: clip(a.uf, 2).toUpperCase(),
  };
  if (address.cep.replace(/\D/g, "").length !== 8 || !address.street || !address.number || !address.district || !address.city || address.uf.length !== 2)
    return bad("Endereço incompleto.");
  if (b.consent !== true) return bad("É preciso aceitar o termo de consentimento.");
  if (b.method !== "pix" && b.method !== "cartao") return bad("Forma de pagamento indisponível.");
  const password = typeof b.password === "string" ? b.password : "";
  if (password) {
    const weak = weakPassword(password);
    if (weak) return bad(weak);
  }
  const method = b.method;

  const db = getDb();

  // O preço vem do banco, nunca do navegador.
  const [progRes, thRes, rowsRes] = await Promise.all([
    db.from("programs").select("id, name, price_cents, max_installments, active").eq("slug", b.programSlug ?? "").maybeSingle(),
    db.from("therapists").select("id").ilike("short", b.therapistId ?? "").eq("active", true).maybeSingle(),
    db.from("settings").select("key, value"),
  ]);
  const prog = progRes.data;
  const th = thRes.data;
  const rows = rowsRes.data;
  if (!prog || !prog.active) return bad("Programa não encontrado.", 404);
  if (!th) return bad("Escolha uma psicanalista.");
  const { count } = await db.from("program_sessions_template").select("id", { count: "exact", head: true }).eq("program_id", prog.id);

  const settings = { ...defaults } as Record<string, unknown>;
  (rows ?? []).forEach((r) => (settings[r.key] = r.value));
  const s = settings as unknown as Settings;

  const installments = method === "cartao" ? Math.min(Math.max(1, Math.floor(b.installments ?? 1)), prog.max_installments) : 1;
  const fee = feeFor(method, prog.price_cents, installments, s);
  const amount = prog.price_cents + fee;

  // Conta de acesso: quem já está logado com este e-mail fica ligado direto; quem é novo e criou senha ganha a conta agora.
  const cu = await currentUser();
  let clientId: string | null = cu && cu.email.toLowerCase() === email ? cu.uid : null;
  let account: "criada" | "existente" | null = null;
  if (!clientId && password) {
    if (await userByEmail(email)) account = "existente"; // não mexe na senha de conta que já existe
    else {
      clientId = await createUser(email, name);
      const h = cpfHash(b.cpf!);
      await upsertLogin(clientId, { password_hash: await hashPassword(password), cpf_hash: h && !(await cpfTaken(h)) ? h : null, email_verified: false });
      await setSessionCookie(clientId, email);
      account = "criada";
    }
  }

  const { data: enr, error: e1 } = await db
    .from("enrollments")
    .insert({
      program_id: prog.id, therapist_id: th.id, client_id: clientId, client_name: name, client_email: email, phone: b.phone,
      cpf_masked: maskCpf(b.cpf!), cpf_encrypted: encryptNote(b.cpf!.replace(/\D/g, "")),
      emergency_name: clip(b.emergencyName, 80) || null, emergency_phone: clip(b.emergencyPhone, 20), address, status: "aguardando_pagamento", credits_total: count || 8,
      price_cents: prog.price_cents, consent_version: s.consentVersion, consent_at: new Date().toISOString(),
    })
    .select("id").single();
  if (e1 || !enr) return bad("Não foi possível iniciar a matrícula. Tente de novo.", 500);

  const { data: pay, error: e2 } = await db
    .from("payments")
    .insert({ enrollment_id: enr.id, gateway: "mercadopago", method, amount_cents: amount, fee_cents: fee, installments, status: "pendente" })
    .select("id").single();
  if (e2 || !pay) {
    await db.from("enrollments").delete().eq("id", enr.id);
    return bad("Não foi possível iniciar o pagamento. Tente de novo.", 500);
  }

  const base = { paymentId: pay.id, method, amountCents: amount, installments, programName: prog.name, email, account };

  // Cartão: a assinatura só é criada no passo seguinte (/api/checkout/card), com o cartão tokenizado no navegador.
  if (method === "cartao") {
    return NextResponse.json({ ...base, pixCode: null, expiresAt: null, monthlyCents: monthlyCents(amount, installments), publicKey: process.env.MP_PUBLIC_KEY ?? null });
  }

  try {
    const expires = new Date(Date.now() + s.pixExpiryMinutes * 60_000);
    const charge = await createPix({
      amountCents: amount,
      description: `Instituto Aurora — ${prog.name}`,
      externalReference: pay.id,
      notificationUrl: siteUrl() ? `${siteUrl()}/api/webhooks/mercadopago` : undefined,
      payer: { name, email, cpf: b.cpf! },
      expiresAt: expires,
    });
    const pixCode = charge.point_of_interaction?.transaction_data?.qr_code ?? null;
    if (!pixCode) throw new MPError(502, "Pix sem código");
    await db.from("payments")
      .update({ external_id: String(charge.id), pix_code: pixCode, expires_at: expires.toISOString(), invoice_url: charge.point_of_interaction?.transaction_data?.ticket_url ?? null })
      .eq("id", pay.id);

    return NextResponse.json({ ...base, pixCode, expiresAt: expires.toISOString() });
  } catch (err) {
    await db.from("payments").update({ status: "expirado" }).eq("id", pay.id);
    await db.from("enrollments").update({ status: "cancelada" }).eq("id", enr.id);
    console.error("mp checkout pix", err instanceof MPError ? `${err.status} ${err.message}` : err);
    return bad("O gateway de pagamento não respondeu. Nada foi cobrado; tente de novo em instantes.", 502);
  }
}

/** Endereço público do site (para o aviso do Mercado Pago). Só https. */
function siteUrl() {
  const u = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
  return u.startsWith("https://") ? u : "";
}
