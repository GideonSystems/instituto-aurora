/* eslint-disable @typescript-eslint/no-explicit-any -- linhas do Supabase sem tipos gerados; validadas campo a campo */
import { NextResponse } from "next/server";
import { decryptNote, encryptNote, enrollmentAccess, getCtx } from "@/lib/server/ctx";

export const maxDuration = 60;
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

const PROMPT = `Você é assistente de uma psicanalista do Instituto AURORA. Recebe a transcrição de um encontro terapêutico em português.
Responda SOMENTE com um JSON válido: {"terapeuta": string, "paciente": string}.
- "terapeuta": resumo clínico para a psicanalista (temas centrais, afetos, falas marcantes, hipóteses a explorar, pontos de atenção/risco, sugestão para o próximo encontro). Use tópicos curtos.
- "paciente": resumo acolhedor e simples para o paciente (o que foi trabalhado, insights do encontro, uma tarefa/reflexão para a semana). Não inclua diagnóstico, interpretação clínica nem dados de terceiros. Tom caloroso, segunda pessoa ("você").
Não invente fatos que não estejam na transcrição.`;

async function summarize(transcript: string): Promise<{ terapeuta: string; paciente: string } | null> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return null;
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
      max_tokens: 3000,
      system: PROMPT,
      messages: [{ role: "user", content: `Transcrição:\n\n${transcript.slice(0, 120000)}` }],
    }),
    signal: AbortSignal.timeout(50000),
  }).catch(() => null);
  if (!res?.ok) return null;
  const j = await res.json().catch(() => null);
  const txt: string = j?.content?.[0]?.text ?? "";
  const m = txt.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const o = JSON.parse(m[0]);
    if (typeof o.terapeuta === "string" && typeof o.paciente === "string") return o;
  } catch {}
  return null;
}

export async function POST(req: Request) {
  const ctx = await getCtx();
  if (!ctx) return bad("Faça login para continuar.", 401);
  const b = (await req.json().catch(() => null)) as Record<string, any> | null;
  if (!b?.op) return bad("Requisição inválida.");
  const { db } = ctx;

  /* Lista os registros de uma matrícula: psicanalista/admin vê tudo; paciente só o resumo liberado */
  if (b.op === "list") {
    const acc = await enrollmentAccess(ctx, String(b.enrollmentId));
    if (!acc) return bad("Sem permissão.", 403);
    const staff = acc.isTherapist || acc.isAdmin;
    const { data } = await db.from("session_records").select("*").eq("enrollment_id", acc.e.id).order("session_no");
    const rows = (data ?? []).filter((r) => staff || (acc.isMember && r.client_released));
    return NextResponse.json({
      records: rows.map((r) => ({
        id: r.id, appointmentId: r.appointment_id, sessionNo: r.session_no, source: r.source, released: r.client_released,
        ai: r.ai_generated, createdAt: r.created_at, summaryClient: r.summary_client ?? "",
        ...(staff ? { summaryTherapist: r.summary_therapist_encrypted ? decryptNote(r.summary_therapist_encrypted) : "", hasTranscript: !!r.transcript_encrypted } : {}),
      })),
    });
  }

  const { data: a } = await db.from("appointments").select("id, enrollment_id, session_no, starts_at").eq("id", String(b.appointmentId)).maybeSingle();
  if (!a) return bad("Encontro não encontrado.", 404);
  const acc = await enrollmentAccess(ctx, a.enrollment_id);
  if (!acc || !(acc.isTherapist || acc.isAdmin)) return bad("Sem permissão.", 403);

  /* Recebe a transcrição (ao vivo ou colada) e gera os dois resumos */
  if (b.op === "process") {
    if (b.consent !== true) return bad("Confirme que o paciente autorizou o registro do encontro.");
    const transcript = String(b.transcript ?? "").trim().slice(0, 200000);
    if (transcript.length < 40) return bad("A transcrição está muito curta para resumir.");
    const out = await summarize(transcript);
    const row = {
      appointment_id: a.id, enrollment_id: a.enrollment_id, session_no: a.session_no,
      source: ["ao_vivo", "meet", "zoom", "colado"].includes(b.source) ? b.source : "colado", consent: true,
      transcript_encrypted: encryptNote(transcript),
      summary_therapist_encrypted: out ? encryptNote(out.terapeuta) : null,
      summary_client: out?.paciente ?? null, client_released: false, ai_generated: !!out, created_by: ctx.userId,
    };
    const { error } = await db.from("session_records").upsert(row, { onConflict: "appointment_id" });
    if (error) return bad("Não foi possível salvar o registro.", 500);
    await db.from("audit_log").insert({ actor: ctx.name, action: "registro_encontro", detail: `${a.session_no} · ${a.id}` });
    return NextResponse.json({ ok: true, ai: !!out, notice: out ? undefined : "Transcrição salva. A IA ainda não está configurada (ANTHROPIC_API_KEY): escreva os resumos manualmente." });
  }

  /* Edita o resumo do paciente / da psicanalista e libera (ou recolhe) para o paciente */
  if (b.op === "save") {
    const patch: Record<string, unknown> = {};
    if (typeof b.summaryClient === "string") patch.summary_client = b.summaryClient.slice(0, 8000);
    if (typeof b.summaryTherapist === "string") patch.summary_therapist_encrypted = encryptNote(b.summaryTherapist.slice(0, 12000));
    if (typeof b.released === "boolean") patch.client_released = b.released;
    const { data: ex } = await db.from("session_records").select("id").eq("appointment_id", a.id).maybeSingle();
    const { error } = ex
      ? await db.from("session_records").update(patch).eq("id", ex.id)
      : await db.from("session_records").insert({ appointment_id: a.id, enrollment_id: a.enrollment_id, session_no: a.session_no, source: "colado", consent: true, created_by: ctx.userId, ...patch });
    if (error) return bad("Não foi possível salvar.", 500);
    return NextResponse.json({ ok: true });
  }

  return bad("Operação desconhecida.");
}
