import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

/**
 * Webhook do Asaas: é a FONTE DE VERDADE do pagamento (a tela só consulta o status).
 * Autenticado pelo cabeçalho `asaas-access-token`. Idempotente: o mesmo evento nunca é aplicado duas vezes.
 */
function tokenOk(got: string | null) {
  const want = process.env.ASAAS_WEBHOOK_TOKEN;
  if (!want || !got) return false;
  const a = Buffer.from(got);
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

interface AsaasEvent {
  id?: string;
  event: string;
  payment?: { id: string; externalReference?: string | null; status?: string; installment?: string | null };
}

export async function POST(req: Request) {
  if (!tokenOk(req.headers.get("asaas-access-token"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const evt = (await req.json().catch(() => null)) as AsaasEvent | null;
  if (!evt?.event || !evt.payment) return NextResponse.json({ ok: true, ignored: true });

  const db = supabaseAdmin();
  const ref = evt.payment.externalReference;
  const q = db.from("payments").select("id, enrollment_id, status, method");
  const { data: pay } = await (ref ? q.eq("id", ref) : q.eq("external_id", evt.payment.id)).maybeSingle();
  if (!pay) return NextResponse.json({ ok: true, ignored: "pagamento desconhecido" });

  // Idempotência.
  const eventId = evt.id ?? `${evt.event}:${evt.payment.id}`;
  const dup = await db.from("webhook_events").insert({ id: eventId, payment_id: pay.id, event: evt.event });
  if (dup.error) return NextResponse.json({ ok: true, duplicate: true });

  const paid = evt.event === "PAYMENT_CONFIRMED" || evt.event === "PAYMENT_RECEIVED";
  const refunded = evt.event === "PAYMENT_REFUNDED" || evt.event === "PAYMENT_DELETED";
  const failed = evt.event === "PAYMENT_OVERDUE" || evt.event === "PAYMENT_CREDIT_CARD_CAPTURE_REFUSED";

  if (paid && pay.status !== "aprovado" && pay.status !== "estornado") {
    await db.from("payments").update({ status: "aprovado", webhook_payload: evt }).eq("id", pay.id);
    const { data: enr } = await db.from("enrollments").update({ status: "ativa" }).eq("id", pay.enrollment_id).select("client_email, program_id, credits_total").single();
    if (enr) {
      const { data: prog } = await db.from("programs").select("name").eq("id", enr.program_id).single();
      await db.from("email_log").insert({
        to_email: enr.client_email,
        subject: `Bem-vinda(o) ao ${prog?.name ?? "Instituto Aurora"}`,
        body: `Seu pagamento foi confirmado e seus ${enr.credits_total} encontros estão liberados. Entre com este e-mail para agendar.`,
      });
    }
    await db.from("audit_log").insert({ actor: "asaas (webhook)", action: "pagamento_aprovado", detail: `${evt.payment.id} · ${pay.enrollment_id}` });
  } else if (refunded && pay.status !== "estornado") {
    await db.from("payments").update({ status: "estornado", webhook_payload: evt }).eq("id", pay.id);
    await db.from("enrollments").update({ status: "cancelada" }).eq("id", pay.enrollment_id);
    await db.from("audit_log").insert({ actor: "asaas (webhook)", action: "estorno", detail: `${evt.payment.id} · ${pay.enrollment_id}` });
  } else if (failed && pay.status === "pendente") {
    await db.from("payments").update({ status: "expirado", webhook_payload: evt }).eq("id", pay.id);
  }
  return NextResponse.json({ ok: true });
}
