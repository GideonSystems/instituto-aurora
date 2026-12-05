/** Ficha de Anamnese do Instituto Aurora (mesmas perguntas da ficha em papel). */

export interface AnamneseField {
  id: string;
  label: string;
  kind?: "text" | "long" | "date" | "choice";
  options?: string[];
  half?: boolean;
}

export const PERSONAL: AnamneseField[] = [
  { id: "nome", label: "Nome completo" },
  { id: "estadoCivil", label: "Estado civil", half: true },
  { id: "nascimento", label: "Data de nascimento", kind: "date", half: true },
  { id: "naturalidade", label: "Naturalidade", half: true },
  { id: "email", label: "E-mail", half: true },
  { id: "pai", label: "Nome do pai", half: true },
  { id: "mae", label: "Nome da mãe", half: true },
  { id: "escolar", label: "Desempenho escolar" },
  { id: "endereco", label: "Endereço completo" },
  { id: "telefone", label: "Telefone", half: true },
  { id: "cep", label: "CEP", half: true },
];

const Q = (n: number, label: string, extra: Partial<AnamneseField> = {}): AnamneseField => ({ id: `q${n}`, label: `${n}. ${label}`, kind: "long", ...extra });

export const QUESTIONS: AnamneseField[] = [
  Q(1, "Qual o principal motivo que te trouxe a esta consulta?"),
  Q(2, "Quando esta situação começou?"),
  Q(3, "Quais os problemas que esta situação tem gerado?"),
  Q(4, "Como é seu relacionamento com seu pai?"),
  Q(5, "Como é seu relacionamento com sua mãe?"),
  Q(6, "Tem irmãos? Se sim, como é seu relacionamento com eles?"),
  Q(7, "Como é seu relacionamento com as demais pessoas da família (avós, cunhados, tios, primos)?"),
  Q(8, "Como está sua condição física (limitações, dores, vitalidade, aparência)?"),
  Q(9, "Está fazendo algum tratamento de saúde? Se sim, quais medicações está tomando?"),
  Q(10, "Como se sente emocionalmente?"),
  Q(11, "Quais acontecimentos foram mais marcantes em sua vida? (na infância, na juventude, atualmente; situações como morte, perdas, traumas, partos, cirurgias, abortos, abandono, mudanças, traição, doenças etc.)"),
  Q(12, "O estresse na sua vida tem sido algo esporádico ou constante? Como você reage a ele?"),
  Q(13, "Você sente algum tipo de ansiedade? Se sim, é algo esporádico ou constante? Como você reage a ela?"),
  Q(14, "Como é sua rotina diária?"),
  Q(15, "Quais são seus hábitos alimentares: saudáveis ou industrializados? Come nos horários certos ou quando dá tempo?"),
  Q(16, "Tem preocupações constantes, medos ou fobias?"),
  Q(17, "Pratica alguma atividade física?"),
  Q(18, "Tem alguma religião? Se sim, participa de alguma atividade na sua comunidade religiosa?"),
  Q(19, "É casada(o)? Se sim, como é sua relação com o cônjuge? Há quanto tempo estão juntos? Qual o nome dele(a)?"),
  Q(20, "Tem filhos? Se sim, quantos e qual a idade deles? Como é sua relação com cada um?"),
  Q(21, "Como você reage às frustrações?"),
  Q(22, "Carrega alguma mágoa ou ressentimento?"),
  Q(23, "Você é o tipo de pessoa que guarda as emoções ou as expõe com facilidade?"),
  Q(24, "Quando é necessário perdoar alguém, você tem facilidade?"),
  Q(25, "Carrega algum sentimento de culpa? Sente que precisa se perdoar de algo?"),
  Q(26, "Descreva três pontos positivos sobre você."),
  Q(27, "Descreva três pontos negativos sobre você."),
  Q(28, "Neste momento, como você definiria sua situação financeira?", { kind: "choice", options: ["Ruim", "Estável", "Boa", "Ótima"] }),
  Q(29, "Como é sua vida social?"),
  Q(30, "Você tem muitos amigos ou é uma pessoa mais reservada? Se considera tímida(o)?"),
  Q(31, "Tem algum hobby, algo que goste de fazer nos tempos livres?"),
  Q(32, "Qual seu conhecimento a respeito da Psicanálise?"),
  Q(33, "Qual seu nível de escolaridade?"),
  Q(34, "Tem algo que queira escrever aqui, alguma informação adicional que ache importante nos relatar?"),
];

export const ALL_FIELDS = [...PERSONAL, ...QUESTIONS];
export type AnamneseData = Record<string, string>;

/** Mantém só os campos conhecidos, como texto e com limite de tamanho. */
export function cleanAnamnese(input: unknown): AnamneseData {
  const src = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const out: AnamneseData = {};
  for (const f of ALL_FIELDS) {
    const v = src[f.id];
    if (typeof v === "string" && v.trim()) out[f.id] = v.trim().slice(0, f.kind === "long" ? 4000 : 200);
  }
  return out;
}

/** Perguntas obrigatórias para considerar a ficha enviada. */
export const REQUIRED = ["nome", "nascimento", "q1", "q2", "q10"];
