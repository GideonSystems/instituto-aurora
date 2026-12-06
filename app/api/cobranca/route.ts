import { NextResponse } from "next/server";
import { db as getDb } from "@/lib/server/db";
import { enrollmentAccess, getCtx, loadSettings } from "@/lib/server/ctx";
import { MPError, createPix } from "@/lib/mercadopago";
import { feeFor, monthlyCents } from "@/lib/payments";
import { clientIp } from "@/lib/server/security";
import { validCpf } from "@/lib/format";
import { sendMail } from "@/lib/server/mail";
import { encryptNote } from "@/lib/server/ctx";
import { BOT_MSG, turnstileOk } from "@/lib/server/security";
import { maskCpf, validEmail } from "@/lib/format";
import { currentUser, setSessionCookie } from "@/lib/server/session";
import { cpfHash, cpfTaken, createUser, hashPassword, upsertLogin, userByEmail, weakPassword } from "@/lib/server/auth";

/**
 * Valor combinado com cada cliente e cobrança por link.
 * - POST op "valor": só a psicanalista da matrícula ou a administração definem/alteram o valor.
 * - GET /api/cobranca?e=<matrícula>: dados públicos da tela de pagamento do link (só nome e valor).
 * - POST op "pagar": o cliente abre o link e paga. O valor SEMPRE vem do banco, nunca do navegador.
 */
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MIN = 500;
const MAX = 2_000_000;

const hits = new Map<string, number[]>();
function limited(key: string, max: number) {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < 10 * 60_000);
  list.push(now);
  hits.set(key, list);
  return list.length > max;
}
const siteUrl = () => {
  const u = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
  return u.startsWith("https://") ? u : "";
};

export async function GET(req: Request) {
  const inv = new URL(req.url).searchParams.get("i");
  if (inv !== null) {
    if (!UUID.test(inv)) return bad("Link inválido.", 404);
    if (limited(`g:${clientIp(req)}`, 60)) return bad("Muitas tentativas. Aguarde alguns minutos.", 429);
    const db = getDb();
    const { data: i } = await db.from("enrollment_invites").select("agreed_price_cents, agreed_mode, agreed_credits, expires_at, enrollment_id, therapist_id").eq("id", inv).maybeSingle();
    if (!i) return bad("Este link de matrícula não está disponível.", 404);
    if (i.enrollment_id) return NextResponse.json({ used: true, enrollmentId: i.enrollment_id }, { headers: { "Cache-Control": "no-store" } });
    if (new Date(i.expires_at) < new Date()) return bad("Este link de matrícula expirou. Peça um novo à sua psicanalista.", 410);
    const [{ data: th }, s] = await Promise.all([db.from("therapists").select("name").eq("id", i.therapist_id).maybeSingle(), loadSettings(db)]);
    return NextResponse.json({
      used: false, therapist: th?.name ?? "", cents: i.agreed_price_cents, mode: i.agreed_mode, credits: i.agreed_credits,
      consentVersion: s.consentVersion, logged: !!(await currentUser()),
    }, { headers: { "Cache-Control": "no-store" } });
  }
  const e = new URL(req.url).searchParams.get("e") ?? "";
  if (!UUID.test(e)) return bad("Link inválido.", 404);
  if (limited(`g:${clientIp(req)}`, 60)) return bad("Muitas tentativas. Aguarde alguns minutos.", 429);
  const db = getDb();
  const { data } = await db.from("enrollments").select("client_name, agreed_price_cents, agreed_mode, agreed_credits, status").eq("id", e).maybeSingle();
  if (!data || !data.agreed_price_cents || data.status === "cancelada") return bad("Este link de pagamento não está disponível.", 404);
  const s = await loadSettings(db);
  return NextResponse.json({
    firstName: String(data.client_name).trim().split(/\s+/)[0],
    cents: data.agreed_price_cents,
    mode: data.agreed_mode === "mensal" ? "mensal" : "avulsa",
    credits: data.agreed_credits ?? 1,
    pixCents: data.agreed_price_cents + feeFor("pix", data.agreed_price_cents, 1, s),
    pixDiscountPct: s.pixDiscountPct ?? 0,
    cardOk: !!process.env.MP_PUBLIC_KEY,
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { op?: string; enrollmentId?: string; cents?: number | null; method?: string; cpf?: string; mode?: string; credits?: number; therapistId?: string; delta?: number; reason?: string; invite?: string; name?: string; email?: string; phone?: string; emergencyName?: string; emergencyPhone?: string; address?: Record<string, unknown>; consent?: boolean; password?: string; captcha?: string } | null;
  if (!b?.op) return bad("Requisição inválida.");

  /* Define ou limpa o valor combinado (psicanalista da matrícula ou administração). */
  if (b.op === "valor") {
    const ctx = await getCtx();
    if (!ctx) return bad("Faça login para continuar.", 401);
    const acc = await enrollmentAccess(ctx, String(b.enrollmentId ?? ""));
    if (!acc || !(acc.isTherapist || acc.isAdmin)) return bad("Você não tem acesso a esta matrícula.", 403);
    const cents = b.cents === null ? null : Math.round(Number(b.cents));
    if (cents !== null && (!Number.isFinite(cents) || cents < MIN || cents > MAX)) return bad("Informe um valor entre R$ 5,00 e R$ 20.000,00.");
    const before = acc.e.agreed_price_cents as number | null;
    const mode = b.mode === "mensal" ? "mensal" : "avulsa";
    const credits = Math.round(Number(b.credits ?? 1));
    if (!Number.isFinite(credits) || credits < 1 || credits > 30) return bad("Informe de 1 a 30 consultas.");
    const { error } = await ctx.db.from("enrollments").update({ agreed_price_cents: cents, agreed_mode: cents === null ? "avulsa" : mode, agreed_credits: credits }).eq("id", acc.e.id);
    if (error) return bad("Não foi possível salvar o valor.", 500);
    const f = (v: number | null) => (v === null ? "sem valor" : `R$ ${(v / 100).toFixed(2).replace(".", ",")}`);
    await ctx.db.from("audit_log").insert({ actor: ctx.name, action: "valor_combinado", detail: `${acc.e.client_name}: ${f(before)} → ${f(cents)}${cents !== null ? (mode === "mensal" ? ` (mensal, ${credits} consultas/mês)` : ` (avulsa, ${credits} consulta${credits > 1 ? "s" : ""})`) : ""}` });
    return NextResponse.json({ ok: true });
  }

  /* Envia o link de pagamento ao cliente por e-mail (ação da psicanalista ou da administração). */
  if (b.op === "enviar") {
    const ctx = await getCtx();
    if (!ctx) return bad("Faça login para continuar.", 401);
    const acc = await enrollmentAccess(ctx, String(b.enrollmentId ?? ""));
    if (!acc || !(acc.isTherapist || acc.isAdmin)) return bad("Você não tem acesso a esta matrícula.", 403);
    if (!acc.e.agreed_price_cents) return bad("Defina o valor antes de enviar o link.");
    const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
    if (!site.startsWith("https://")) return bad("O endereço público do site não está configurado.", 500);
    const valor = `R$ ${(acc.e.agreed_price_cents / 100).toFixed(2).replace(".", ",")}`;
    const mensal = acc.e.agreed_mode === "mensal";
    const n = acc.e.agreed_credits ?? 1;
    const first = String(acc.e.client_name).trim().split(/\s+/)[0];
    await sendMail(ctx.db, acc.e.client_email, mensal ? "Sua assinatura mensal de atendimento" : "Pagamento do seu atendimento",
      `Olá, ${first}.

${mensal ? `Para manter o seu atendimento, a assinatura é de ${valor} por mês, no cartão. Ela libera ${n} consulta${n > 1 ? "s" : ""} por mês e continua até você ou a sua psicanalista cancelarem.` : `O valor combinado para o seu atendimento é ${valor}, com ${n} consulta${n > 1 ? "s" : ""}. Você pode pagar com Pix ou cartão pelo botão abaixo.`}

${site}/pagar/${acc.e.id}`);
    await ctx.db.from("audit_log").insert({ actor: ctx.name, action: "link_cobranca_enviado", detail: `${acc.e.client_name} · ${valor}` });
    return NextResponse.json({ ok: true });
  }

  /* O cliente abre o link e escolhe como pagar. */
  if (b.op === "pagar") {
    const ip = clientIp(req);
    if (limited(`p:${ip}`, 10)) return bad("Muitas tentativas. Aguarde alguns minutos.", 429);
    const id = String(b.enrollmentId ?? "");
    if (!UUID.test(id)) return bad("Link inválido.", 404);
    if (b.method !== "pix" && b.method !== "cartao") return bad("Forma de pagamento indisponível.");
    if (!validCpf(b.cpf ?? "")) return bad("CPF inválido.");
    const db = getDb();
    const { data: en } = await db.from("enrollments").select("id, client_name, client_email, agreed_price_cents, agreed_mode, agreed_credits, status").eq("id", id).maybeSingle();
    if (!en || !en.agreed_price_cents || en.status === "cancelada") return bad("Este link de pagamento não está disponível.", 404);
    const mensal = en.agreed_mode === "mensal";
    if (mensal && b.method !== "cartao") return bad("A assinatura mensal é no cartão de crédito.");
    const method = b.method;
    const s = await loadSettings(db);
    const fee = mensal ? 0 : feeFor(method, en.agreed_price_cents, 1, s);
    const amount = en.agreed_price_cents + fee;
    const installments = mensal ? 0 : 1; // 0 = assinatura sem data final

    if (method === "cartao" && !process.env.MP_PUBLIC_KEY) return bad("O pagamento com cartão está indisponível agora. Use o Pix.");
    const { data: pay, error } = await db.from("payments")
      .insert({ enrollment_id: en.id, gateway: "mercadopago", method, amount_cents: amount, fee_cents: fee, installments, status: "pendente", kind: "cobranca", credits: en.agreed_credits ?? 1 })
      .select("id").single();
    if (error || !pay) return bad("Não foi possível iniciar o pagamento. Tente de novo.", 500);
    const base = { paymentId: pay.id, method, amountCents: amount, installments, programName: "Atendimento", email: en.client_email, account: null, kind: "cobranca" as const };

    if (method === "cartao") {
      return NextResponse.json({ ...base, pixCode: null, expiresAt: null, monthlyCents: monthlyCents(amount, installments), publicKey: process.env.MP_PUBLIC_KEY ?? null });
    }
    try {
      const expires = new Date(Date.now() + s.pixExpiryMinutes * 60_000);
      const charge = await createPix({
        amountCents: amount,
        description: "Instituto Aurora — Atendimento",
        externalReference: pay.id,
        notificationUrl: siteUrl() ? `${siteUrl()}/api/webhooks/mercadopago` : undefined,
        payer: { name: en.client_name, email: en.client_email, cpf: b.cpf! },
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
      console.error("mp cobranca pix", err instanceof MPError ? `${err.status} ${err.message}` : err);
      return bad("O gateway de pagamento não respondeu. Nada foi cobrado; tente de novo em instantes.", 502);
    }
  }
  /* Libera consultas sem pagamento (cortesia, pacote combinado fora do sistema etc.). Cada crédito é uma consulta. */
  if (b.op === "credito") {
    const ctx = await getCtx();
    if (!ctx) return bad("Faça login para continuar.", 401);
    const acc = await enrollmentAccess(ctx, String(b.enrollmentId ?? ""));
    if (!acc || !(acc.isTherapist || acc.isAdmin)) return bad("Você não tem acesso a esta matrícula.", 403);
    const n = Math.round(Number(b.delta));
    if (!Number.isFinite(n) || n < 1 || n > 30) return bad("Informe de 1 a 30 consultas.");
    if (acc.e.status === "cancelada") return bad("A matrícula está cancelada.", 409);
    const reason = String(b.reason ?? "").trim().slice(0, 140) || "liberação sem pagamento";
    const { error } = await ctx.db.from("enrollments").update({
      credit_adjust: (acc.e.credit_adjust ?? 0) + n,
      ...(acc.e.status === "concluida" || acc.e.status === "aguardando_pagamento" ? { status: "ativa" } : {}),
    }).eq("id", acc.e.id);
    if (error) return bad("Não foi possível liberar as consultas.", 500);
    await ctx.db.from("audit_log").insert({ actor: ctx.name, action: "ajuste_creditos", detail: `${acc.e.client_name}: +${n} · ${reason}` });
    return NextResponse.json({ ok: true });
  }

  /* Cria o link de matrícula: a psicanalista (ou a administração) escolhe o valor, o modo e as consultas. */
  if (b.op === "convite") {
    const ctx = await getCtx();
    if (!ctx) return bad("Faça login para continuar.", 401);
    const isAdmin = ctx.role === "admin";
    const therapistId = isAdmin ? String(b.therapistId ?? ctx.therapistRowId ?? "") : ctx.therapistRowId;
    if (!therapistId || (!isAdmin && !ctx.therapistRowId)) return bad("Escolha a psicanalista do atendimento.", 403);
    // No painel a psicanalista vem pelo nome curto; internamente é o código (uuid). Aceita os dois.
    const { data: th } = UUID.test(therapistId)
      ? await ctx.db.from("therapists").select("id").eq("id", therapistId).maybeSingle()
      : await ctx.db.from("therapists").select("id").ilike("short", therapistId).maybeSingle();
    if (!th) return bad("Psicanalista não encontrada.");
    const cents = Math.round(Number(b.cents));
    if (!Number.isFinite(cents) || cents < MIN || cents > MAX) return bad("Informe um valor entre R$ 5,00 e R$ 20.000,00.");
    const credits = Math.round(Number(b.credits ?? 1));
    if (!Number.isFinite(credits) || credits < 1 || credits > 30) return bad("Informe de 1 a 30 consultas.");
    const mode = b.mode === "mensal" ? "mensal" : "avulsa";
    const { data: row, error } = await ctx.db.from("enrollment_invites").insert({ therapist_id: th.id, created_by: ctx.name, agreed_price_cents: cents, agreed_mode: mode, agreed_credits: credits }).select("id").single();
    if (error || !row) return bad("Não foi possível criar o link.", 500);
    await ctx.db.from("audit_log").insert({ actor: ctx.name, action: "link_matricula_criado", detail: `R$ ${(cents / 100).toFixed(2).replace(".", ",")} · ${mode} · ${credits} consulta(s)` });
    return NextResponse.json({ ok: true, id: row.id });
  }

  /* O cliente preenche a ficha pelo link: cria a conta, a matrícula e segue para o pagamento. */
  if (b.op === "ficha") {
    const ip = clientIp(req);
    if (limited(`f:${ip}`, 8)) return bad("Muitas tentativas. Aguarde alguns minutos.", 429);
    if (!(await turnstileOk(b.captcha, ip))) return bad(BOT_MSG, 403);
    const invId = String(b.invite ?? "");
    if (!UUID.test(invId)) return bad("Link inválido.", 404);
    const name = (b.name ?? "").trim();
    const email = (b.email ?? "").trim().toLowerCase();
    if (name.split(/\s+/).length < 2) return bad("Informe nome e sobrenome.");
    if (!validEmail(email)) return bad("E-mail inválido.");
    if (!validCpf(b.cpf ?? "")) return bad("CPF inválido.");
    const digits = (v?: string) => (v ?? "").replace(/\D/g, "");
    if (digits(b.phone).length < 10) return bad("WhatsApp inválido.");
    if (digits(b.emergencyPhone).length < 10) return bad("Telefone de emergência inválido.");
    if (digits(b.emergencyPhone) === digits(b.phone)) return bad("O telefone de emergência deve ser de outra pessoa.");
    const a = b.address ?? {};
    const clip = (v: unknown, n = 120) => String(v ?? "").trim().slice(0, n);
    const address = { cep: clip(a.cep, 9), street: clip(a.street), number: clip(a.number, 20), complement: clip(a.complement, 60), district: clip(a.district, 80), city: clip(a.city, 80), uf: clip(a.uf, 2).toUpperCase() };
    if (address.cep.replace(/\D/g, "").length !== 8 || !address.street || !address.number || !address.district || !address.city || address.uf.length !== 2) return bad("Endereço incompleto.");
    if (b.consent !== true) return bad("É preciso aceitar o termo de consentimento.");
    const password = typeof b.password === "string" ? b.password : "";
    if (password) { const weak = weakPassword(password); if (weak) return bad(weak); }

    const db = getDb();
    const { data: inv } = await db.from("enrollment_invites").select("*").eq("id", invId).maybeSingle();
    if (!inv) return bad("Este link de matrícula não está disponível.", 404);
    if (inv.enrollment_id) return NextResponse.json({ enrollmentId: inv.enrollment_id, account: null });
    if (new Date(inv.expires_at) < new Date()) return bad("Este link de matrícula expirou. Peça um novo à sua psicanalista.", 410);
    const { data: prog } = await db.from("programs").select("id").eq("slug", "atendimento-individual").maybeSingle();
    if (!prog) return bad("Atendimento indisponível no momento.", 500);
    const s = await loadSettings(db);

    const cu = await currentUser();
    let clientId: string | null = cu && cu.email.toLowerCase() === email ? cu.uid : null;
    let account: "criada" | "existente" | null = null;
    if (!clientId && password) {
      if (await userByEmail(email)) account = "existente";
      else {
        clientId = await createUser(email, name);
        const h = cpfHash(b.cpf!);
        await upsertLogin(clientId, { password_hash: await hashPassword(password), cpf_hash: h && !(await cpfTaken(h)) ? h : null, email_verified: false });
        await setSessionCookie(clientId, email);
        account = "criada";
      }
    }
    const { data: enr, error } = await db.from("enrollments").insert({
      program_id: prog.id, therapist_id: inv.therapist_id, client_id: clientId, client_name: name, client_email: email, phone: b.phone,
      cpf_masked: maskCpf(b.cpf!), cpf_encrypted: encryptNote(digits(b.cpf)),
      emergency_name: clip(b.emergencyName, 80) || null, emergency_phone: clip(b.emergencyPhone, 20), address,
      status: "aguardando_pagamento", credits_total: 0, price_cents: 0, consent_version: s.consentVersion, consent_at: new Date().toISOString(),
      agreed_price_cents: inv.agreed_price_cents, agreed_mode: inv.agreed_mode, agreed_credits: inv.agreed_credits,
    }).select("id").single();
    if (error || !enr) return bad("Não foi possível concluir a matrícula. Tente de novo.", 500);
    const { data: won } = await db.from("enrollment_invites").update({ enrollment_id: enr.id }).eq("id", invId).is("enrollment_id", null).select("id");
    if (!won?.length) { await db.from("enrollments").delete().eq("id", enr.id); return bad("Este link de matrícula já foi utilizado.", 409); }
    await db.from("audit_log").insert({ actor: name, action: "matricula_por_link", detail: `${email} · ${inv.created_by}` });
    return NextResponse.json({ enrollmentId: enr.id, account });
  }

  return bad("Operação desconhecida.");
}
