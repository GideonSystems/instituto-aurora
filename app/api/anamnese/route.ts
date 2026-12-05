import { NextResponse } from "next/server";
import { encryptNote, enrollmentAccess, getCtx } from "@/lib/server/ctx";
import { anamneseDoc, readAnamnese } from "@/lib/server/prontuario";
import { sendMail } from "@/lib/server/mail";
import { cleanAnamnese, REQUIRED } from "@/lib/anamnese";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Ficha de anamnese: o paciente preenche; psicanalista e admin leem, corrigem e baixam em PDF. */
export async function POST(req: Request) {
  const ctx = await getCtx();
  if (!ctx) return bad("Faça login para continuar.", 401);
  const b = (await req.json().catch(() => null)) as { op?: string; enrollmentId?: string; data?: unknown } | null;
  if (!b?.op || !b.enrollmentId) return bad("Requisição inválida.");
  const acc = await enrollmentAccess(ctx, String(b.enrollmentId));
  if (!acc) return bad("Sem permissão.", 403);
  const { db } = ctx;
  const e = acc.e;

  if (b.op === "get") {
    const an = await readAnamnese(db, e.id);
    const a = e.address as Record<string, string> | null;
    const prefill = {
      nome: e.client_name ?? "", email: e.client_email ?? "", telefone: e.phone ?? "",
      endereco: a ? `${a.street}, ${a.number}${a.complement ? ` ${a.complement}` : ""}, ${a.district}, ${a.city}/${a.uf}` : "",
      cep: a?.cep ?? "",
    };
    return NextResponse.json({ data: an?.data ?? null, updatedAt: an?.updatedAt ?? null, prefill });
  }

  if (b.op === "save") {
    if (!acc.isMember && !acc.isTherapist && !acc.isAdmin) return bad("Sem permissão.", 403);
    const data = cleanAnamnese(b.data);
    const missing = REQUIRED.filter((k) => !data[k]);
    if (missing.length) return bad("Preencha pelo menos nome, data de nascimento e as perguntas 1, 2 e 10.");
    const first = !(await readAnamnese(db, e.id));
    const { error } = await db.from("anamneses").upsert(
      { enrollment_id: e.id, data_encrypted: encryptNote(JSON.stringify(data)), updated_by: ctx.userId, updated_at: new Date().toISOString() },
      { onConflict: "enrollment_id" },
    );
    if (error) return bad("Não foi possível salvar a ficha.", 500);
    if (first && acc.isMember) {
      const { data: th } = await db.from("therapists").select("email").eq("id", e.therapist_id).single();
      if (th?.email && !th.email.endsWith(".example")) {
        await sendMail(db, th.email, `Ficha de anamnese de ${e.client_name}`, `${e.client_name} preencheu a ficha de anamnese. Ela está na ficha do paciente, na sua agenda.`);
      }
    }
    return NextResponse.json({ ok: true });
  }

  if (b.op === "pdf") {
    const doc = await anamneseDoc(db, e);
    return new NextResponse(new Uint8Array(doc.pdf), {
      headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="${doc.name}"`, "cache-control": "no-store" },
    });
  }

  return bad("Operação desconhecida.");
}
