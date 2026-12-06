import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { decryptNote, loadSettings, type Admin } from "./ctx";
import { anamnesePdf, pacientePdf, prontuarioPdf, type PatientInfo, type Prontuario, type SessionInfo } from "./pdf";
import { sendPdf, sendText } from "./whatsapp";
import type { AnamneseData } from "@/lib/anamnese";

/* ——————— IA: transcrição → prontuário estruturado ——————— */

const Schema = z.object({
  demanda: z.string(),
  temas: z.array(z.string()),
  evolucao: z.string(),
  afetos: z.string(),
  intervencoes: z.string(),
  hipoteses: z.string(),
  riscos: z.string(),
  plano: z.string(),
  tarefa: z.string(),
  resumoPaciente: z.string(),
});

const SYSTEM = `Você é assistente clínico de psicanalistas do Instituto Aurora. Recebe a transcrição de um encontro terapêutico on-line em português do Brasil e redige o registro de prontuário desse encontro.

Escreva em português do Brasil, em linguagem clínica clara e respeitosa, na terceira pessoa ("a paciente relata…", "o paciente traz…"). Use somente o que está na transcrição: não invente fatos, nomes, datas, diagnósticos nem medicações. Se algo não apareceu, diga "Não abordado neste encontro.". A transcrição pode ter erros de reconhecimento de voz e não identificar quem fala: deduza pelo contexto e não cite trechos sem sentido.

Campos:
- demanda: o que o paciente trouxe para o encontro (2 a 4 frases).
- temas: de 3 a 7 temas centrais, cada um em poucas palavras.
- evolucao: síntese do encontro, como foi o percurso da sessão e mudanças em relação ao que o paciente traz (1 a 3 parágrafos curtos).
- afetos: afetos predominantes e falas marcantes do paciente (pode citar frases curtas entre aspas).
- intervencoes: o que o psicanalista fez, perguntou ou apontou.
- hipoteses: leituras clínicas e hipóteses a explorar, apresentadas como hipóteses, nunca como diagnóstico.
- riscos: sinais de risco (ideação suicida, autolesão, violência, abuso, crise). Se não houver nenhum, escreva exatamente "Nenhum sinal de risco identificado na transcrição.". Se houver, descreva com objetividade e recomende contato prioritário.
- plano: sugestões para o próximo encontro.
- tarefa: uma tarefa ou reflexão simples para o paciente fazer na semana, escrita para o paciente.
- resumoPaciente: resumo acolhedor para o próprio paciente ler, em segunda pessoa ("você"), em 1 a 3 parágrafos curtos: o que foi trabalhado e os principais insights. Sem hipóteses clínicas, sem diagnóstico, sem termos técnicos e sem informações sobre terceiros que o paciente não tenha dito.`;

/** Há alguma IA configurada (Claude ou Gemini)? */
export const aiEnabled = () => !!(process.env.ANTHROPIC_API_KEY || process.env.GEMINI_API_KEY);

export async function generateProntuario(transcript: string): Promise<Prontuario | null> {
  if (!process.env.ANTHROPIC_API_KEY) return process.env.GEMINI_API_KEY ? generateGemini(transcript) : null;
  const client = new Anthropic();
  try {
    const res = await client.messages.parse({
      model: process.env.ANTHROPIC_MODEL || "claude-opus-5-5",
      max_tokens: 16000,
      system: SYSTEM,
      output_config: { effort: "medium", format: zodOutputFormat(Schema) },
      messages: [{ role: "user", content: `<transcricao>\n${transcript}\n</transcricao>` }],
    });
    if (res.stop_reason === "refusal") {
      console.error("prontuario: recusa", res.stop_details?.category);
      return null;
    }
    return res.parsed_output ?? null;
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) console.error("prontuario: ANTHROPIC_API_KEY inválida");
    else if (e instanceof Anthropic.RateLimitError) console.error("prontuario: limite de uso da IA atingido");
    else if (e instanceof Anthropic.APIError) console.error(`prontuario: erro da IA ${e.status}`, e.message);
    else console.error("prontuario: falha", e);
    return null;
  }
}

/** Mesmo prontuário pelo Gemini (Google), com resposta em JSON no formato do Schema. */
async function generateGemini(transcript: string): Promise<Prontuario | null> {
  const model = process.env.GEMINI_MODEL || "gemini-pro-latest";
  const str = { type: "STRING" };
  const keys = Object.keys(Schema.shape) as (keyof typeof Schema.shape)[];
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
      signal: AbortSignal.timeout(180_000),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: "user", parts: [{ text: `<transcricao>\n${transcript}\n</transcricao>` }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: {
            type: "OBJECT",
            properties: Object.fromEntries(keys.map((k) => [k, k === "temas" ? { type: "ARRAY", items: str } : str])),
            required: keys,
            propertyOrdering: keys,
          },
        },
      }),
    });
    const j = await res.json().catch(() => null);
    if (!res.ok) {
      console.error(`prontuario: erro do Gemini ${res.status}`, j?.error?.message ?? "");
      return null;
    }
    const text = (j?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("");
    if (!text) {
      console.error("prontuario: Gemini sem resposta", j?.candidates?.[0]?.finishReason ?? j?.promptFeedback?.blockReason);
      return null;
    }
    const parsed = Schema.safeParse(JSON.parse(text));
    if (!parsed.success) {
      console.error("prontuario: resposta do Gemini fora do formato");
      return null;
    }
    return parsed.data;
  } catch (e) {
    console.error("prontuario: falha no Gemini", e instanceof Error ? e.message : e);
    return null;
  }
}

/** Prontuário mínimo, montado com o que a psicanalista escreveu (sem IA). */
export function manualProntuario(therapist: string, client: string): Prontuario {
  const na = "Não registrado.";
  return {
    demanda: na, temas: [], evolucao: therapist || na, afetos: "", intervencoes: "", hipoteses: "",
    riscos: "", plano: "", tarefa: "", resumoPaciente: client || "Resumo ainda não escrito pela sua psicanalista.",
  };
}

/* ——————— Dados do paciente e do encontro ——————— */

const fmtCpf = (d: string) => (d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : d);
const fmtDateBr = (iso: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso); return m ? `${m[3]}/${m[2]}/${m[1]}` : iso; };
const fmtDateTime = (ts: string) => {
  const s = String(ts).replace(" ", "T");
  return `${fmtDateBr(s)} às ${s.slice(11, 16)}`;
};

export async function readAnamnese(db: Admin, enrollmentId: string): Promise<{ data: AnamneseData; updatedAt: string } | null> {
  const { data } = await db.from("anamneses").select("data_encrypted, updated_at").eq("enrollment_id", enrollmentId).maybeSingle();
  if (!data) return null;
  try { return { data: JSON.parse(decryptNote(data.data_encrypted)), updatedAt: data.updated_at }; } catch { return null; }
}

export async function patientInfo(db: Admin, e: Record<string, any>): Promise<PatientInfo> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const an = await readAnamnese(db, e.id);
  const a = e.address as Record<string, string> | null;
  const cpf = e.cpf_encrypted ? decryptNote(e.cpf_encrypted) : "";
  return {
    name: e.client_name,
    cpf: cpf && !cpf.startsWith("[") ? fmtCpf(cpf) : (e.cpf_masked ?? ""),
    birth: an?.data.nascimento ? fmtDateBr(an.data.nascimento) : "",
    phone: e.phone ?? "",
    email: e.client_email,
    emergency: [e.emergency_name, e.emergency_phone].filter(Boolean).join(" · "),
    address: a ? `${a.street}, ${a.number}${a.complement ? ` ${a.complement}` : ""} · ${a.district} · ${a.city}/${a.uf} · CEP ${a.cep}` : (an?.data.endereco ?? ""),
  };
}

const SOURCES: Record<string, string> = { ao_vivo: "Transcrição ao vivo", meet: "Transcrição do Google Meet", zoom: "Transcrição do Zoom", colado: "Transcrição enviada", arquivo: "Arquivo de transcrição" };

export async function recordContext(db: Admin, recordId: string) {
  const { data: r } = await db.from("session_records").select("*").eq("id", recordId).maybeSingle();
  if (!r) return null;
  const [{ data: e }, { data: a }] = await Promise.all([
    db.from("enrollments").select("*").eq("id", r.enrollment_id).single(),
    db.from("appointments").select("starts_at, session_no").eq("id", r.appointment_id).single(),
  ]);
  if (!e || !a) return null;
  const [{ data: prog }, { data: th }, { count }] = await Promise.all([
    db.from("programs").select("name, session_minutes").eq("id", e.program_id).single(),
    db.from("therapists").select("name, title, short").eq("id", e.therapist_id).single(),
    db.from("program_sessions_template").select("id", { count: "exact", head: true }).eq("program_id", e.program_id),
  ]);
  const session: SessionInfo = {
    program: prog?.name ?? "Programa", sessionNo: a.session_no, totalSessions: count || e.credits_total || 8,
    date: fmtDateTime(a.starts_at), minutes: prog?.session_minutes ?? 50,
    therapist: th?.name ?? "Psicanalista", therapistTitle: th?.title || "Psicanalista · Instituto Aurora", source: SOURCES[r.source] ?? "Registro",
  };
  let pr: Prontuario;
  if (r.prontuario_encrypted) {
    try { pr = JSON.parse(decryptNote(r.prontuario_encrypted)); } catch { pr = manualProntuario("", ""); }
  } else {
    pr = manualProntuario(r.summary_therapist_encrypted ? decryptNote(r.summary_therapist_encrypted) : "", "");
  }
  if (r.summary_client) {
    // a edição da psicanalista prevalece; "Para esta semana:" volta a ser a tarefa
    const [resumo, ...rest] = String(r.summary_client).split(/\n*\s*Para esta semana:\s*/);
    pr.resumoPaciente = resumo.trim();
    if (rest.length) pr.tarefa = rest.join(" ").trim();
  }
  return { r, e, session, pr, patient: await patientInfo(db, e) };
}

const slug = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase();

export async function buildDocs(db: Admin, recordId: string) {
  const c = await recordContext(db, recordId);
  if (!c) return null;
  const base = `${slug(c.patient.name)}-encontro-${c.session.sessionNo}`;
  return {
    ctx: c,
    full: { name: `prontuario-${base}.pdf`, make: () => prontuarioPdf(c.patient, c.session, c.pr, !!c.r.ai_generated) },
    patient: { name: `registro-${base}.pdf`, make: () => pacientePdf(c.patient, c.session, c.pr) },
  };
}

export async function anamneseDoc(db: Admin, e: Record<string, any>) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const an = await readAnamnese(db, e.id);
  const { data: th } = await db.from("therapists").select("name").eq("id", e.therapist_id).single();
  const p = await patientInfo(db, e);
  const pdf = await anamnesePdf(p, th?.name ?? "", an?.data ?? {}, an ? fmtDateTime(an.updatedAt.replace("T", " ")) : "-");
  return { pdf, name: `anamnese-${slug(e.client_name)}.pdf` };
}

/* ——————— Envio automático por WhatsApp ——————— */

export async function deliver(db: Admin, recordId: string, opts: { force?: boolean } = {}) {
  const settings = await loadSettings(db);
  if (!opts.force && settings.prontuarioAutoSend === false) return { sent: [] as string[], skipped: "envio automático desligado" };
  const docs = await buildDocs(db, recordId);
  if (!docs) return { sent: [], skipped: "registro não encontrado" };
  const { ctx } = docs;
  const sent: string[] = [];
  const first = ctx.patient.name.split(" ")[0];
  const risk = ctx.pr.riscos && !/^nenhum sinal/i.test(ctx.pr.riscos.trim());

  // Equipe: prontuário completo
  const full = await docs.full.make();
  const admins = String(settings.whatsappAdminNumbers ?? "").split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);
  for (const n of admins) {
    const ok = await sendPdf(db, n, full, docs.full.name,
      `Prontuário · ${ctx.patient.name} · encontro ${ctx.session.sessionNo} (${ctx.session.therapist})${risk ? "\n⚠️ Atenção: há sinal de risco no registro." : ""}`,
      "prontuario_equipe", recordId);
    if (ok) sent.push(`equipe ${n}`);
  }

  // Paciente: via do paciente (padrão) ou prontuário completo
  if (ctx.e.phone) {
    const completo = settings.prontuarioPatientCopy === "completo";
    const pdf = completo ? full : await docs.patient.make();
    const ok = await sendPdf(db, ctx.e.phone, pdf, completo ? docs.full.name : docs.patient.name,
      `Olá, ${first}! Aqui está o registro do seu encontro ${ctx.session.sessionNo} no Instituto Aurora. Ele também fica na sua jornada no site.`,
      "prontuario_paciente", recordId);
    if (ok) {
      sent.push("paciente");
      await db.from("session_records").update({ client_released: true }).eq("id", recordId);
    }
  }
  const entry = { at: new Date().toISOString(), sent };
  await db.from("session_records").update({ send_log: [...((ctx.r.send_log as unknown[]) ?? []), entry] }).eq("id", recordId);
  return { sent };
}

export { sendText };
