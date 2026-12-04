/**
 * Dados do controlador exibidos nas páginas legais. PREENCHER antes de divulgar o site
 * (razão social, CNPJ e e-mail do encarregado são exigidos pela LGPD e pelo CDC).
 */
export const LEGAL = {
  company: process.env.NEXT_PUBLIC_LEGAL_NAME || "Instituto Aurora [razão social a definir]",
  cnpj: process.env.NEXT_PUBLIC_LEGAL_CNPJ || "[CNPJ a definir]",
  address: process.env.NEXT_PUBLIC_LEGAL_ADDRESS || "[endereço a definir]",
  dpoName: process.env.NEXT_PUBLIC_DPO_NAME || "Encarregado de Proteção de Dados",
  dpoEmail: process.env.NEXT_PUBLIC_DPO_EMAIL || "[e-mail do encarregado a definir]",
  updated: "4 de dezembro de 2026",
};
