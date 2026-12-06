/* eslint-disable @typescript-eslint/no-explicit-any -- linhas do banco sem tipos gerados; validadas campo a campo */
import { NextResponse } from "next/server";
import { decryptNote, getCtx, toLocalIso } from "@/lib/server/ctx";

/** Tudo que a pessoa logada pode ver, já filtrado no servidor pelo papel dela. */
export async function GET() {
  const ctx = await getCtx();
  if (!ctx) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  const { db } = ctx;

  const [progs, ths] = await Promise.all([db.from("programs").select("id, slug"), db.from("therapists").select("id, short")]);
  const slug = new Map((progs.data ?? []).map((p) => [p.id, p.slug]));
  const tshort = new Map((ths.data ?? []).map((t) => [t.id, String(t.short).toLowerCase()]));

  // Só as colunas usadas abaixo: sem CPF criptografado, endereço ou o JSON bruto do webhook a cada atualização.
  const C = {
    enrollments: "id, program_id, therapist_id, client_id, partner_id, client_name, client_email, phone, cpf_masked, partner_name, partner_email, partner_status, status, credits_total, credit_adjust, price_cents, consent_version, consent_at, created_at",
    payments: "id, enrollment_id, gateway, method, amount_cents, fee_cents, installments, status, external_id, pix_code, created_at, expires_at",
    appointments: "id, enrollment_id, therapist_id, session_no, starts_at, status, meet_url, needs_approval, created_at",
    checkins: "id, enrollment_id, author_id, session_no, mood, text, task_answer, risk, created_at",
    clinical_notes: "id, enrollment_id, session_no, body_encrypted, created_at",
    risk_alerts: "id, enrollment_id, checkin_id, message_id, handled, created_at",
    messages: "id, enrollment_id, member_id, author_role, body, created_at",
  };
  let q = db.from("enrollments").select(C.enrollments).order("created_at", { ascending: false });
  if (ctx.role === "admin") q = q.limit(500);
  else if (ctx.role === "terapeuta" && ctx.therapistRowId) q = q.eq("therapist_id", ctx.therapistRowId);
  else q = q.or(`client_id.eq.${ctx.userId},partner_id.eq.${ctx.userId}`);
  const { data: enr } = await q;
  const enrs = enr ?? [];
  const ids = enrs.map((e) => e.id);
  const none = ids.length === 0;
  const inIds = <T,>(table: keyof typeof C) => (none ? Promise.resolve({ data: [] as T[] }) : db.from(table).select(C[table]).in("enrollment_id", ids));

  const isStaff = ctx.role !== "cliente";
  const profIds = new Set<string>();
  enrs.forEach((e) => { if (e.client_id) profIds.add(e.client_id); if (e.partner_id) profIds.add(e.partner_id); });
  const tids = [...new Set(enrs.map((e) => e.therapist_id))];
  // Tudo que só depende das matrículas sai em paralelo, numa rodada só ao banco.
  const [pay, apt, chk, notes, alerts, msgs, apr, profRes, busyRes] = await Promise.all([
    inIds<Record<string, unknown>>("payments"),
    inIds<Record<string, unknown>>("appointments"),
    inIds<Record<string, unknown>>("checkins"),
    isStaff ? inIds<Record<string, unknown>>("clinical_notes") : Promise.resolve({ data: [] }),
    isStaff ? inIds<Record<string, unknown>>("risk_alerts") : Promise.resolve({ data: [] }),
    inIds<Record<string, unknown>>("messages"),
    ctx.role === "admin" ? db.from("approvals").select("id, kind, ref_id, payload, enrollment_id, created_at, status").order("created_at", { ascending: false }).limit(200) : Promise.resolve({ data: [] }),
    profIds.size ? db.from("profiles").select("id, email").in("id", [...profIds]) : Promise.resolve({ data: [] as { id: string; email: string }[] }),
    // Horários ocupados das psicanalistas do cliente (só o horário, sem dados de ninguém), para a agenda não mostrar conflito.
    ctx.role === "cliente" && tids.length
      ? db.from("appointments").select("therapist_id, starts_at")
        .in("therapist_id", tids).in("status", ["aguardando_aprovacao", "confirmado", "realizado", "falta"]).gte("starts_at", new Date(Date.now() - 864e5).toISOString())
      : Promise.resolve({ data: [] as { therapist_id: string; starts_at: string }[] }),
  ]);
  const profs = profRes.data;
  const emailOf = new Map((profs ?? []).map((p) => [p.id, p.email as string]));

  const myMsgs = ((msgs.data ?? []) as Record<string, any>[]).filter((m) => isStaff || m.member_id === ctx.userId);
  const myChecks = ((chk.data ?? []) as Record<string, any>[]).filter((c) => isStaff || c.author_id === ctx.userId);

  const busy = ((busyRes.data ?? []) as { therapist_id: string; starts_at: string }[]).map((x) => ({ therapistId: tshort.get(x.therapist_id) ?? "", start: toLocalIso(x.starts_at) }));

  const out: Record<string, unknown> = {
    enrollments: enrs.map((e) => {
      const pays = ((pay.data ?? []) as Record<string, any>[]).filter((p) => p.enrollment_id === e.id).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
      return {
        id: e.id, programId: slug.get(e.program_id) ?? "", therapistId: tshort.get(e.therapist_id) ?? "",
        clientName: e.client_name, clientEmail: e.client_email, phone: e.phone ?? "", cpfMasked: e.cpf_masked ?? "",
        partner: e.partner_email ? { name: e.partner_name ?? "", email: e.partner_email, status: e.partner_status ?? "convidado" } : undefined,
        status: e.status, creditsTotal: e.credits_total, creditAdjust: e.credit_adjust, priceCents: e.price_cents, agreedPriceCents: e.agreed_price_cents ?? null, agreedMode: e.agreed_mode ?? "avulsa", agreedCredits: e.agreed_credits ?? 1,
        paymentId: pays[0]?.id ?? "", consentVersion: e.consent_version, consentAt: e.consent_at, createdAt: e.created_at,
      };
    }),
    payments: ((pay.data ?? []) as Record<string, any>[]).map((p) => ({
      id: p.id, enrollmentId: p.enrollment_id, gateway: p.gateway, method: p.method, amountCents: p.amount_cents, feeCents: p.fee_cents,
      installments: p.installments, status: p.status, kind: p.kind ?? "programa", externalId: p.external_id ?? "", pixCode: p.pix_code ?? undefined, createdAt: p.created_at, expiresAt: p.expires_at ?? undefined,
    })),
    appointments: [
      ...((apt.data ?? []) as Record<string, any>[]).map((a) => ({
        id: a.id, enrollmentId: a.enrollment_id, therapistId: tshort.get(a.therapist_id) ?? "", sessionNo: a.session_no,
        start: toLocalIso(a.starts_at), status: a.status, meetUrl: a.meet_url ?? "", needsApproval: a.needs_approval, createdAt: a.created_at,
      })),
      ...busy.map((b, i) => ({ id: `busy-${i}`, enrollmentId: "busy", therapistId: b.therapistId, sessionNo: 0, start: b.start, status: "confirmado", meetUrl: "", needsApproval: false, createdAt: "" })),
    ],
    checkins: myChecks.map((c) => ({
      id: c.id, enrollmentId: c.enrollment_id, authorEmail: emailOf.get(c.author_id) ?? "", sessionNo: c.session_no, mood: c.mood,
      text: c.text, taskAnswer: c.task_answer, risk: c.risk, createdAt: c.created_at,
    })),
    notes: ((notes.data ?? []) as Record<string, any>[]).map((n) => ({ id: n.id, enrollmentId: n.enrollment_id, sessionNo: n.session_no, text: decryptNote(n.body_encrypted), createdAt: n.created_at })),
    alerts: ((alerts.data ?? []) as Record<string, any>[]).map((a) => ({ id: a.id, enrollmentId: a.enrollment_id, checkinId: a.checkin_id ?? "", messageId: a.message_id ?? undefined, createdAt: a.created_at, handled: a.handled })),
    messages: myMsgs.map((m) => ({ id: m.id, enrollmentId: m.enrollment_id, memberEmail: emailOf.get(m.member_id) ?? "", authorRole: m.author_role, body: m.body, createdAt: m.created_at })),
    approvals: ((apr.data ?? []) as Record<string, any>[]).map((a) => ({ id: a.id, kind: a.kind, refId: a.ref_id, payload: a.payload ?? undefined, enrollmentId: a.enrollment_id, createdAt: a.created_at, status: a.status })),
    outbox: [] as unknown[],
    audit: [] as unknown[],
  };

  if (ctx.role === "admin") {
    const [mails, aud] = await Promise.all([
      db.from("email_log").select("id, to_email, subject, body, created_at").order("created_at", { ascending: false }).limit(100),
      db.from("audit_log").select("id, actor, action, detail, created_at").order("created_at", { ascending: false }).limit(200),
    ]);
    out.outbox = (mails.data ?? []).map((m) => ({ id: m.id, to: m.to_email, subject: m.subject, body: m.body, createdAt: m.created_at }));
    out.audit = (aud.data ?? []).map((a) => ({ id: a.id, at: a.created_at, actor: a.actor, action: a.action, detail: a.detail }));
  }
  return NextResponse.json(out, { headers: { "Cache-Control": "no-store" } });
}
