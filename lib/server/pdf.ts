import "server-only";
import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb } from "pdf-lib";
import { PERSONAL, QUESTIONS, type AnamneseData } from "@/lib/anamnese";

/** Papel timbrado do Instituto Aurora em PDF (A4), com as cores e o símbolo da marca. */

const EMERALD = rgb(10 / 255, 46 / 255, 37 / 255);
const GOLD = rgb(212 / 255, 175 / 255, 55 / 255);
const PAPER = rgb(248 / 255, 246 / 255, 240 / 255);
const INK = rgb(29 / 255, 42 / 255, 38 / 255);
const SOFT = rgb(95 / 255, 107 / 255, 101 / 255);
const W = 595.28, H = 841.89, M = 56;

export const CONTACT = {
  site: (process.env.NEXT_PUBLIC_SITE_URL || "https://centralaurora.com.br").replace(/^https?:\/\//, ""),
  whatsapp: process.env.NEXT_PUBLIC_WHATSAPP || "(21) 97193-2210",
};

/* Caracteres fora do WinAnsi (emojis etc.) não existem nas fontes padrão do PDF. */
const EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
function clean(s: string) {
  let out = "";
  for (const ch of String(s ?? "").replace(/\t/g, "  ").replace(/\r/g, "")) {
    const c = ch.codePointAt(0)!;
    if (ch === "\n" || (c >= 32 && c <= 126) || (c >= 160 && c <= 255) || EXTRA.includes(ch)) out += ch;
    else if (ch === "−") out += "-";
  }
  return out;
}

const MARK = [
  "M46 4h10l38 90H78L46 14Z",
  "M44 4l6 6L17 75 4 94h19l1-6Z",
];
const LEAF = "M17 75C32 69 46 62 55 50 36 60 27 76 24 94H19c-1-6-2-12-2-19Z";

interface Fonts { serif: PDFFont; serifB: PDFFont; serifI: PDFFont; sans: PDFFont; sansB: PDFFont }

class Writer {
  page!: PDFPage;
  y = 0;
  constructor(public pdf: PDFDocument, public f: Fonts, public docTitle: string, public docSub: string) {}

  static async create(title: string, sub: string) {
    const pdf = await PDFDocument.create();
    pdf.setTitle(`${title} · Instituto Aurora`);
    pdf.setAuthor("Instituto Aurora");
    pdf.setCreator("Instituto Aurora");
    const f: Fonts = {
      serif: await pdf.embedFont(StandardFonts.TimesRoman),
      serifB: await pdf.embedFont(StandardFonts.TimesRomanBold),
      serifI: await pdf.embedFont(StandardFonts.TimesRomanItalic),
      sans: await pdf.embedFont(StandardFonts.Helvetica),
      sansB: await pdf.embedFont(StandardFonts.HelveticaBold),
    };
    const w = new Writer(pdf, f, title, sub);
    w.newPage();
    return w;
  }

  newPage() {
    const p = this.pdf.addPage([W, H]);
    this.page = p;
    // marca d'água
    for (const d of MARK) p.drawSvgPath(d, { x: W - 300, y: H / 2 + 150, scale: 3.2, color: EMERALD, opacity: 0.035 });
    p.drawSvgPath(LEAF, { x: W - 300, y: H / 2 + 150, scale: 3.2, color: GOLD, opacity: 0.06 });
    // faixa do cabeçalho
    p.drawRectangle({ x: 0, y: H - 96, width: W, height: 96, color: EMERALD });
    p.drawRectangle({ x: 0, y: H - 99, width: W, height: 3, color: GOLD });
    for (const d of MARK) p.drawSvgPath(d, { x: M, y: H - 22, scale: 0.5, color: PAPER });
    p.drawSvgPath(LEAF, { x: M, y: H - 22, scale: 0.5, color: GOLD });
    p.drawText("I N S T I T U T O", { x: M + 62, y: H - 42, size: 7, font: this.f.sans, color: PAPER });
    p.drawText("AURORA", { x: M + 60, y: H - 66, size: 26, font: this.f.serifB, color: PAPER });
    p.drawText("Desperte uma nova versão de si.", { x: M + 61, y: H - 82, size: 9, font: this.f.serifI, color: GOLD });
    const t = clean(this.docTitle.toUpperCase());
    const tw = this.f.sansB.widthOfTextAtSize(t, 9);
    p.drawText(t, { x: W - M - tw, y: H - 50, size: 9, font: this.f.sansB, color: GOLD });
    const s = clean(this.docSub);
    const sw = this.f.sans.widthOfTextAtSize(s, 8.5);
    p.drawText(s, { x: W - M - sw, y: H - 64, size: 8.5, font: this.f.sans, color: PAPER });
    this.y = H - 130;
  }

  ensure(h: number) { if (this.y - h < 78) this.newPage(); }

  lines(text: string, font: PDFFont, size: number, width: number) {
    const out: string[] = [];
    for (const para of clean(text).split("\n")) {
      if (!para.trim()) { out.push(""); continue; }
      let line = "";
      for (const word of para.split(/\s+/)) {
        const t = line ? `${line} ${word}` : word;
        if (font.widthOfTextAtSize(t, size) <= width) line = t;
        else {
          if (line) out.push(line);
          // palavra maior que a linha: quebra à força
          let wd = word;
          while (font.widthOfTextAtSize(wd, size) > width) {
            let i = wd.length;
            while (i > 1 && font.widthOfTextAtSize(wd.slice(0, i), size) > width) i--;
            out.push(wd.slice(0, i)); wd = wd.slice(i);
          }
          line = wd;
        }
      }
      out.push(line);
    }
    return out;
  }

  text(text: string, o: { font?: PDFFont; size?: number; color?: ReturnType<typeof rgb>; indent?: number; gap?: number; lead?: number } = {}) {
    const font = o.font ?? this.f.sans, size = o.size ?? 10, lead = o.lead ?? size * 1.45, x = M + (o.indent ?? 0);
    for (const l of this.lines(text, font, size, W - M - x)) {
      this.ensure(lead);
      if (l) this.page.drawText(l, { x, y: this.y - size, size, font, color: o.color ?? INK });
      this.y -= lead;
    }
    this.y -= o.gap ?? 6;
  }

  heading(text: string) {
    this.ensure(48);
    this.y -= 8;
    this.page.drawText(clean(text), { x: M, y: this.y - 15, size: 15, font: this.f.serifB, color: EMERALD });
    this.y -= 21;
    this.page.drawRectangle({ x: M, y: this.y, width: 34, height: 1.6, color: GOLD });
    this.y -= 10;
  }

  /** Bloco "rótulo: valor" em duas colunas. */
  grid(rows: [string, string][]) {
    const colW = (W - 2 * M - 16) / 2;
    for (let i = 0; i < rows.length; i += 2) {
      const pair = rows.slice(i, i + 2);
      const heights = pair.map(([, v]) => this.lines(v || "-", this.f.sans, 10, colW).length * 14 + 14);
      const h = Math.max(...heights);
      this.ensure(h + 4);
      pair.forEach(([k, v], j) => {
        const x = M + j * (colW + 16);
        this.page.drawText(clean(k.toUpperCase()), { x, y: this.y - 8, size: 7, font: this.f.sansB, color: SOFT });
        let yy = this.y - 22;
        for (const l of this.lines(v || "-", this.f.sans, 10, colW)) {
          this.page.drawText(l, { x, y: yy, size: 10, font: this.f.sans, color: INK }); yy -= 14;
        }
      });
      this.y -= h + 4;
    }
    this.y -= 4;
  }

  label(text: string) {
    this.ensure(30);
    this.page.drawText(clean(text), { x: M, y: this.y - 10, size: 9.5, font: this.f.sansB, color: EMERALD });
    this.y -= 15;
  }

  bullets(items: string[]) {
    for (const it of items.filter(Boolean)) {
      this.ensure(14);
      this.page.drawCircle({ x: M + 4, y: this.y - 6.5, size: 1.8, color: GOLD });
      this.text(it, { indent: 14, gap: 2 });
    }
    this.y -= 4;
  }

  signature(name: string, title: string) {
    this.ensure(90);
    this.y -= 40;
    const x = M, w = 230;
    this.page.drawLine({ start: { x, y: this.y }, end: { x: x + w, y: this.y }, thickness: 0.7, color: INK });
    this.page.drawText(clean(name), { x, y: this.y - 14, size: 11, font: this.f.serifB, color: EMERALD });
    this.page.drawText(clean(title), { x, y: this.y - 27, size: 8.5, font: this.f.sans, color: SOFT });
    this.y -= 40;
  }

  async finish(footerNote: string) {
    const pages = this.pdf.getPages();
    pages.forEach((p, i) => {
      p.drawRectangle({ x: M, y: 52, width: W - 2 * M, height: 0.6, color: GOLD });
      p.drawText(clean(`Instituto Aurora · ${CONTACT.site} · WhatsApp ${CONTACT.whatsapp}`), { x: M, y: 38, size: 7.5, font: this.f.sans, color: SOFT });
      const pg = `${i + 1} / ${pages.length}`;
      p.drawText(pg, { x: W - M - this.f.sans.widthOfTextAtSize(pg, 7.5), y: 38, size: 7.5, font: this.f.sans, color: SOFT });
      p.drawText(clean(footerNote), { x: M, y: 27, size: 6.5, font: this.f.sans, color: SOFT });
    });
    return Buffer.from(await this.pdf.save());
  }
}

/* ——————————————— Documentos ——————————————— */

export interface PatientInfo {
  name: string; cpf?: string; birth?: string; phone?: string; email?: string;
  emergency?: string; address?: string;
}
export interface SessionInfo {
  program: string; sessionNo: number; totalSessions: number; date: string; minutes: number;
  therapist: string; therapistTitle: string; source: string;
}
export interface Prontuario {
  demanda: string; temas: string[]; evolucao: string; afetos: string; intervencoes: string;
  hipoteses: string; riscos: string; plano: string; tarefa: string; resumoPaciente: string;
}

const CONF = "Documento confidencial. Contém dados de saúde protegidos pela LGPD (Lei 13.709/2018). Não compartilhe.";

export async function prontuarioPdf(p: PatientInfo, s: SessionInfo, pr: Prontuario, ai: boolean) {
  const w = await Writer.create("Prontuário · Registro de atendimento", `Encontro ${s.sessionNo} de ${s.totalSessions} · ${s.date}`);
  w.heading("Identificação do paciente");
  w.grid([
    ["Nome", p.name], ["CPF", p.cpf ?? ""],
    ["Data de nascimento", p.birth ?? ""], ["WhatsApp", p.phone ?? ""],
    ["E-mail", p.email ?? ""], ["Contato de emergência", p.emergency ?? ""],
    ["Endereço", p.address ?? ""], ["", ""],
  ].filter(([k]) => k !== "" ) as [string, string][]);
  w.heading("Atendimento");
  w.grid([
    ["Programa", s.program], ["Encontro", `${s.sessionNo} de ${s.totalSessions} · ${s.minutes} min · on-line`],
    ["Data e hora", s.date], ["Psicanalista", `${s.therapist}`],
    ["Registro", s.source], ["Qualificação", s.therapistTitle],
  ]);
  const sec = (t: string, v: string) => { if (v?.trim()) { w.label(t); w.text(v); } };
  w.heading("Evolução clínica");
  sec("Demanda trazida", pr.demanda);
  if (pr.temas?.length) { w.label("Temas abordados"); w.bullets(pr.temas); }
  sec("Síntese do encontro", pr.evolucao);
  sec("Afetos e falas marcantes", pr.afetos);
  sec("Intervenções do psicanalista", pr.intervencoes);
  sec("Leituras e hipóteses a explorar", pr.hipoteses);
  sec("Pontos de atenção e risco", pr.riscos);
  sec("Plano para o próximo encontro", pr.plano);
  sec("Tarefa / reflexão proposta", pr.tarefa);
  if (ai) w.text("Registro elaborado com apoio de inteligência artificial a partir da transcrição autorizada pelo paciente. Cabe ao psicanalista responsável revisá-lo.", { size: 8, color: SOFT, gap: 0 });
  w.signature(s.therapist, s.therapistTitle);
  return w.finish(CONF);
}

export async function pacientePdf(p: PatientInfo, s: SessionInfo, pr: Prontuario) {
  const w = await Writer.create("Registro do seu encontro", `Encontro ${s.sessionNo} de ${s.totalSessions} · ${s.date}`);
  w.text(`Olá, ${p.name.split(" ")[0]}.`, { font: w.f.serifB, size: 18, color: EMERALD, gap: 4 });
  w.text(`Este é o registro do seu encontro ${s.sessionNo} do ${s.program}, com ${s.therapist}.`, { color: SOFT, gap: 10 });
  w.heading("O que trabalhamos");
  w.text(pr.resumoPaciente);
  if (pr.temas?.length) { w.heading("Temas do encontro"); w.bullets(pr.temas); }
  if (pr.tarefa?.trim()) { w.heading("Para esta semana"); w.text(pr.tarefa); }
  w.text("Se algo pesar antes do próximo encontro, escreva para a sua psicanalista pela sua jornada no site. Em crise ou risco imediato, ligue para o CVV: 188 (24 horas, gratuito).", { size: 8.5, color: SOFT });
  w.signature(s.therapist, s.therapistTitle);
  return w.finish("Documento pessoal e confidencial do paciente (LGPD).");
}

export async function anamnesePdf(p: PatientInfo, therapist: string, data: AnamneseData, updatedAt: string) {
  const w = await Writer.create("Ficha de anamnese", `Atualizada em ${updatedAt}`);
  w.heading("Dados pessoais");
  const br = (v: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v); return m ? `${m[3]}/${m[2]}/${m[1]}` : v; };
  const rows = PERSONAL.map((f) => [f.label, f.kind === "date" ? br(data[f.id] ?? "") : (data[f.id] ?? "")] as [string, string]);
  rows.push(["CPF", p.cpf ?? ""], ["Contato de emergência", p.emergency ?? ""], ["Psicanalista", therapist]);
  if (rows.length % 2) rows.push(["", ""]);
  w.grid(rows);
  w.heading("Questões para avaliação");
  for (const q of QUESTIONS) {
    w.label(q.label);
    w.text(data[q.id] || "Não respondido.", { color: data[q.id] ? INK : SOFT });
  }
  return w.finish(CONF);
}
