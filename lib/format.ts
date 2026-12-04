export const brl = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const maskCpf = (raw: string) => {
  const d = raw.replace(/\D/g, "");
  return d.length === 11 ? `***.***.***-${d.slice(9)}` : "";
};
export const fmtCpf = (raw: string) => {
  const d = raw.replace(/\D/g, "").slice(0, 11);
  return d
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
};
export const validCpf = (raw: string) => {
  const d = raw.replace(/\D/g, "");
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  const calc = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return calc(9) === Number(d[9]) && calc(10) === Number(d[10]);
};
export const fmtPhone = (raw: string) => {
  const d = raw.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
};
export const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim());

export const uid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-3)}`;

/** Sinais de risco nos check-ins: aciona tela de apoio (CVV 188) e alerta o terapeuta. */
const RISK = [
  /\bme matar\b/i,
  /\bsuic[ií]d/i,
  /\bacabar com (tudo|a minha vida|minha vida)\b/i,
  /\bn[ãa]o quero (mais )?viver\b/i,
  /\bmelhor (se )?eu (n[ãa]o existisse|morresse)\b/i,
  /\bme machucar\b/i,
  /\b(quero|queria|vontade de|penso em|pensando em) morrer\b/i,
  /\btirar (a )?(minha )?vida\b/i,
  /\bn[ãa]o (vejo|tem) (mais )?(sentido|sa[ií]da)\b/i,
  /\bautoles[ãa]o\b/i,
  /\bme cortar\b/i,
  /\b(ele|ela|meu marido|minha esposa|meu parceiro|minha parceira) (me )?(bate|bateu|agrid|amea[çc]a)/i,
  /\bviol[êe]ncia\b/i,
  /\btenho medo (dele|dela) \b/i,
];
export const hasRisk = (text: string) => RISK.some((r) => r.test(text));
