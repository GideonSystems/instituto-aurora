export type Role = "cliente" | "terapeuta" | "admin";
export type IconKey = "wind" | "sprout" | "messages" | "anchor" | "link" | "flower" | "sunrise";

export interface Track {
  id: string;
  slug: string;
  name: string;
  summary: string;
  format: "individual" | "casal";
  accent: string;
}

export interface SessionTemplate {
  no: number;
  theme: string;
  goal: string;
  task: string;
  material: string;
}

export interface Program {
  id: string;
  slug: string;
  trackId: string;
  name: string;
  tagline: string;
  format: "individual" | "casal";
  audience: string;
  objectives: string[];
  promise: string;
  priceCents: number;
  maxInstallments: number;
  sessionMinutes: number;
  active: boolean;
  order: number;
  icon: IconKey;
  sessions: SessionTemplate[];
  /** Texto provisório, ainda a ser revisado com a equipe do Instituto. */
  draft?: boolean;
}

export interface Credential { title: string; org: string; year: string; file?: string; verify?: string }

export interface Therapist {
  id: string;
  name: string;
  short: string;
  email: string;
  bio: string;
  focus: string[];
  /** título profissional, ex.: Psicanalista Clínica | CBO */
  title?: string;
  credentials?: Credential[];
  /** 1 = segunda … 5 = sexta */
  weekdays: number[];
  startHour: number;
  endHour: number;
  programIds: string[] | "all";
}

export interface Settings {
  startHour: number;
  endHour: number;
  approvalFromHour: number;
  lateSlotNeedsApproval: boolean;
  minAdvanceHours: number;
  rescheduleDeadlineHours: number;
  lateRescheduleNeedsApproval: boolean;
  pixExpiryMinutes: number;
  passFee: boolean;
  pixFeePct: number;
  pixDiscountPct: number;
  cardFeeBasePct: number;
  cardFeePerInstallmentPct: number;
  pixDirectEnabled: boolean;
  pixDirectNeedsApproval: boolean;
  pixKey: string;
  consentVersion: string;
  /** WhatsApp: números (com DDD) que recebem o prontuário completo */
  whatsappAdminNumbers?: string;
  /** o que o paciente recebe: "resumo" (via do paciente) ou "completo" */
  prontuarioPatientCopy?: "resumo" | "completo";
  /** envia automaticamente por WhatsApp ao processar a transcrição */
  prontuarioAutoSend?: boolean;
}

export type EnrollmentStatus = "aguardando_pagamento" | "ativa" | "concluida" | "cancelada";

export interface Enrollment {
  id: string;
  programId: string;
  therapistId: string;
  clientName: string;
  clientEmail: string;
  phone: string;
  cpfMasked: string;
  partner?: { name: string; email: string; status: "convidado" | "ativo" };
  status: EnrollmentStatus;
  creditsTotal: number;
  creditAdjust: number;
  priceCents: number;
  /** Valor combinado com este cliente (definido pela psicanalista ou administração). */
  agreedPriceCents?: number | null;
  /** avulsa = cobrança única por link; mensal = assinatura mensal no cartão, até ser cancelada. */
  /** Consultas liberadas a cada pagamento (avulsa) ou a cada mês (assinatura). */
  agreedCredits?: number;
  agreedMode?: "avulsa" | "mensal";
  paymentId: string;
  consentVersion: string;
  consentAt: string;
  createdAt: string;
}

export type AppointmentStatus =
  | "aguardando_aprovacao"
  | "confirmado"
  | "realizado"
  | "falta"
  | "remarcado"
  | "cancelado";

export interface Appointment {
  id: string;
  enrollmentId: string;
  therapistId: string;
  sessionNo: number;
  /** Horário local de Brasília, "YYYY-MM-DDTHH:mm" */
  start: string;
  status: AppointmentStatus;
  meetUrl: string;
  needsApproval: boolean;
  createdAt: string;
}

export type PaymentMethod = "pix" | "cartao" | "pix_direto";
export type PaymentStatus = "pendente" | "aprovado" | "expirado" | "estornado" | "aguardando_confirmacao";

export interface Payment {
  id: string;
  enrollmentId: string;
  gateway: string;
  method: PaymentMethod;
  amountCents: number;
  feeCents: number;
  installments: number;
  status: PaymentStatus;
  kind?: "programa" | "cobranca";
  externalId: string;
  pixCode?: string;
  createdAt: string;
  expiresAt?: string;
}

export interface Checkin {
  id: string;
  enrollmentId: string;
  authorEmail: string;
  sessionNo: number;
  mood: 1 | 2 | 3 | 4 | 5;
  text: string;
  taskAnswer: string;
  risk: boolean;
  createdAt: string;
}

export interface ClinicalNote {
  id: string;
  enrollmentId: string;
  sessionNo: number;
  text: string;
  createdAt: string;
}

export interface RiskAlert {
  id: string;
  enrollmentId: string;
  checkinId: string;
  /** Alerta vindo de uma mensagem do canal de dúvidas. */
  messageId?: string;
  createdAt: string;
  handled: boolean;
}

export type ApprovalKind = "horario_noturno" | "pix_direto" | "remarcacao_fora_prazo";
export interface Approval {
  id: string;
  kind: ApprovalKind;
  refId: string;
  /** Para remarcação: o novo horário solicitado. */
  payload?: string;
  enrollmentId: string;
  createdAt: string;
  status: "pendente" | "aprovado" | "recusado";
}

export interface Message {
  id: string;
  enrollmentId: string;
  /** E-mail de quem é a conversa (cliente ou parceiro). */
  memberEmail: string;
  authorRole: "cliente" | "terapeuta";
  body: string;
  createdAt: string;
  /** Só na tela: mensagem já mostrada, ainda a caminho do servidor. */
  pending?: boolean;
}

export interface Mail {
  id: string;
  to: string;
  subject: string;
  body: string;
  createdAt: string;
}

export interface AuditEntry {
  id: string;
  at: string;
  actor: string;
  action: string;
  detail: string;
}

export interface Session {
  email: string;
  role: Role;
  name: string;
  therapistId?: string;
  /** true = login real no servidor; false/ausente = conta de demonstração local. */
  real?: boolean;
}

export interface DB {
  tracks: Track[];
  programs: Program[];
  therapists: Therapist[];
  settings: Settings;
  holidays: string[];
  enrollments: Enrollment[];
  appointments: Appointment[];
  payments: Payment[];
  checkins: Checkin[];
  notes: ClinicalNote[];
  alerts: RiskAlert[];
  messages: Message[];
  approvals: Approval[];
  outbox: Mail[];
  audit: AuditEntry[];
  session: Session | null;
  seeded: boolean;
}
