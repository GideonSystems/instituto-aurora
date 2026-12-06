/* eslint-disable @typescript-eslint/no-explicit-any -- linhas do banco sem tipos gerados; validadas campo a campo */
import { NextResponse } from "next/server";
import { decryptNote, encryptNote, enrollmentAccess, getCtx } from "@/lib/server/ctx";
import { aiEnabled, buildDocs, deliver, generateProntuario } from "@/lib/server/prontuario";

export const maxDuration = 300;
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Texto de um arquivo de transcrição: .txt, .vtt e .srt (Zoom/Meet) ou .pdf. */
async function fileText(name: string, b64: string): Promise<string> {
  const buf = Buffer.from(b64, "base64");
  if (buf.length > 15 * 1024 * 1024) throw new Error("Arquivo maior que 15 MB.");
  const ext = name.toLowerCase().split(".").pop();
  if (ext === "pdf") {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const doc = await getDocumentProxy(new Uint8Array(buf));
    const { text } = await extractText(doc, { mergePages: true });
    return text;
  }
  if (ext === "txt" || ext === "vtt" || ext === "srt" || ext === "md") {
    let t = buf.toString("utf8").replace(/^﻿/, "");
    if (ext === "vtt" || ext === "srt") {
      t = t.split(/\r?\n/)
        .filter((l) => l.trim() && !/^WEBVTT/.test(l) && !/^\d+$/.test(l.trim()) && !/-->/.test(l) && !/^NOTE\b/.test(l))
        .map((l) => l.replace(/<v\s+([^>]+)>/g, "$1: ").replace(/<[^>]+>/g, ""))
        .join("\n");
    }
    return t;
  }
  throw new Error("Envie a transcrição em .txt, .pdf, .vtt ou .srt.");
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
        ...(staff ? {
          summaryTherapist: r.summary_therapist_encrypted ? decryptNote(r.summary_therapist_encrypted) : "",
          hasTranscript: !!r.transcript_encrypted, hasProntuario: !!r.prontuario_encrypted,
          sends: (r.send_log as { at: string; sent: string[] }[] | null) ?? [],
        } : {}),
      })),
    });
  }

  /* PDF: prontuário completo (equipe) ou via do paciente */
  if (b.op === "pdf") {
    const { data: r } = await db.from("session_records").select("id, enrollment_id, client_released").eq("id", String(b.recordId)).maybeSingle();
    if (!r) return bad("Registro não encontrado.", 404);
    const acc = await enrollmentAccess(ctx, r.enrollment_id);
    if (!acc) return bad("Sem permissão.", 403);
    const staff = acc.isTherapist || acc.isAdmin;
    const kind = staff && b.kind === "completo" ? "full" : "patient";
    if (!staff && !r.client_released) return bad("Sem permissão.", 403);
    const docs = await buildDocs(db, r.id);
    if (!docs) return bad("Registro não encontrado.", 404);
    const doc = docs[kind];
    const pdf = await doc.make();
    return new NextResponse(new Uint8Array(pdf), {
      headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="${doc.name}"`, "cache-control": "no-store" },
    });
  }

  if (b.op === "send") {
    const { data: r } = await db.from("session_records").select("id, enrollment_id").eq("id", String(b.recordId)).maybeSingle();
    if (!r) return bad("Registro não encontrado.", 404);
    const acc = await enrollmentAccess(ctx, r.enrollment_id);
    if (!acc || !(acc.isTherapist || acc.isAdmin)) return bad("Sem permissão.", 403);
    const out = await deliver(db, r.id, { force: true });
    return NextResponse.json({ ok: true, sent: out.sent });
  }

  const { data: a } = await db.from("appointments").select("id, enrollment_id, session_no, starts_at").eq("id", String(b.appointmentId)).maybeSingle();
  if (!a) return bad("Encontro não encontrado.", 404);
  const acc = await enrollmentAccess(ctx, a.enrollment_id);
  if (!acc || !(acc.isTherapist || acc.isAdmin)) return bad("Sem permissão.", 403);

  /* Recebe a transcrição (ao vivo, colada ou arquivo .txt/.pdf), gera o prontuário e envia */
  if (b.op === "process") {
    if (b.consent !== true) return bad("Confirme que o paciente autorizou o registro do encontro.");
    let transcript = String(b.transcript ?? "");
    let source = ["ao_vivo", "meet", "zoom", "colado"].includes(b.source) ? b.source : "colado";
    if (b.file?.base64) {
      try { transcript = await fileText(String(b.file.name ?? "transcricao.txt"), String(b.file.base64)); source = "arquivo"; }
      catch (e) { return bad(e instanceof Error ? e.message : "Não foi possível ler o arquivo."); }
    }
    transcript = transcript.replace(/\n{3,}/g, "\n\n").trim().slice(0, 400000);
    if (transcript.length < 40) return bad("A transcrição está muito curta (ou o PDF é só imagem, sem texto).");

    const pr = await generateProntuario(transcript);
    const row = {
      appointment_id: a.id, enrollment_id: a.enrollment_id, session_no: a.session_no, source, consent: true,
      transcript_encrypted: encryptNote(transcript),
      prontuario_encrypted: pr ? encryptNote(JSON.stringify(pr)) : null,
      summary_therapist_encrypted: pr ? encryptNote([pr.evolucao, pr.hipoteses && `Hipóteses: ${pr.hipoteses}`, pr.riscos && `Riscos: ${pr.riscos}`, pr.plano && `Próximo encontro: ${pr.plano}`].filter(Boolean).join("\n\n")) : null,
      summary_client: pr ? [pr.resumoPaciente, pr.tarefa && `Para esta semana: ${pr.tarefa}`].filter(Boolean).join("\n\n") : null,
      client_released: false, ai_generated: !!pr, created_by: ctx.userId,
    };
    const { error } = await db.from("session_records").upsert(row, { onConflict: "appointment_id" });
    if (error) return bad("Não foi possível salvar o registro.", 500);
    const { data: rec } = await db.from("session_records").select("id").eq("appointment_id", a.id).single();
    await db.from("audit_log").insert({ actor: ctx.name, action: "registro_encontro", detail: `${a.session_no} · ${a.id}` });
    if (!pr) {
      return NextResponse.json({ ok: true, ai: false, recordId: rec?.id, notice: aiEnabled()
        ? "Transcrição salva, mas a IA não conseguiu gerar o resumo agora. Escreva os resumos ou tente de novo mais tarde."
        : "Transcrição salva. A IA ainda não está configurada: escreva os resumos e use “Enviar por WhatsApp”." });
    }
    const out = rec ? await deliver(db, rec.id) : { sent: [] as string[] };
    const sentTxt = out.sent.length ? `Enviado por WhatsApp: ${out.sent.join(", ")}.` : "Prontuário gerado. O WhatsApp ainda não está conectado: baixe o PDF ou reenvie depois.";
    return NextResponse.json({ ok: true, ai: true, recordId: rec?.id, sent: out.sent, notice: `Prontuário pronto. ${sentTxt}` });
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
