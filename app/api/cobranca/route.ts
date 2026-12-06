import { NextResponse } from "next/server";
import { db as getDb } from "@/lib/server/db";
import { enrollmentAccess, getCtx, loadSettings } from "@/lib/server/ctx";
import { MPError, createPix } from "@/lib/mercadopago";
import { feeFor, monthlyCents } from "@/lib/payments";
import { validCpf } from "@/lib/format";
import { clientIp } from "@/lib/server/security";
import { sendMail } from "@/lib/server/mail";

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
  const b = (await req.json().catch(() => null)) as { op?: string; enrollmentId?: string; cents?: number | null; method?: string; cpf?: string; mode?: string; credits?: number } | null;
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
  return bad("Operação desconhecida.");
}
